import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { devices } from 'playwright';
import { build } from 'vite';
import { launchBrowser, serveDist } from './prerender.mjs';

process.env.VITE_ENABLE_LEAD_EVENTS = process.argv.includes('--events-off') ? 'false' : 'true';
const api = 'https://mock.ritzyard.invalid/api';
process.env.VITE_API_URL = api;
const root = fileURLToPath(new URL('../', import.meta.url));
const directory = fileURLToPath(new URL('../node_modules/.cache/ritzyard-lead-test', import.meta.url));
await build({root, mode: 'production', logLevel: 'warn', build: {outDir: directory, emptyOutDir: true}});
const server = await serveDist({capture: true, directory});
let browser;
try {
  const {origin} = server;
  browser = await launchBrowser();
  const page = await browser.newPage({...devices['Pixel 7'], locale: 'en-IN', serviceWorkers: 'block', reducedMotion: 'reduce'});
  page.setDefaultTimeout(15000);
  await page.addInitScript(() => {
    localStorage.setItem('hasVisitedBefore', 'true');
    localStorage.setItem('preferredLanguage', 'en');
    window.dataLayer = [];
  });
  const uploads = [];
  let healthProbes = null;
  await page.route('**/*', async (route) => {
    const request = route.request();
    const url = request.url();
    if (url.startsWith(`${origin}/`) && request.method() === 'GET') return route.continue();
    if (!url.startsWith(`${api}/`)) return route.abort();
    const headers = {'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-allow-headers': 'content-type'};
    if (request.method() === 'OPTIONS') return route.fulfill({status: 204, headers});
    if (request.method() === 'GET' && url === `${api}/health`) {
      if (healthProbes !== null) {
        healthProbes++;
        if (healthProbes === 1) return route.fulfill({status: 502, body: 'Bad Gateway'});
        return route.fulfill({headers, json: {success: true, ready: healthProbes > 2}});
      }
      return route.fulfill({headers, json: {success: true}});
    }
    if (request.method() === 'GET') return route.fulfill({headers, json: {success: false, message: 'Mock status'}});
    if (request.method() !== 'POST' || url !== `${api}/supplier/submit`) return route.abort();
    uploads.push({contentType: request.headers()['content-type'], body: request.postData(), healthProbes});
    if (uploads.length === 1) return route.fulfill({status: 502, body: 'Bad Gateway'});
    if (uploads.length === 2) return route.fulfill({status: 400, headers, json: {success: false, message: 'Mock rejection'}});
    return route.fulfill({headers, json: {success: true}});
  });

  await page.goto(`${origin}/sell-steel-products-online`, {waitUntil: 'domcontentloaded'});
  await page.getByRole('link', {name: 'Start your supplier application'}).click();
  await page.waitForURL('**/onboarding');
  await fill({companyName: 'Test Supplier', email: 'supplier@example.test', phone: '9000000000', contactPerson: 'Test Contact', password: 'MockPassword123!', confirmPassword: 'MockPassword123!'});
  await page.locator('#terms').check();
  const next = page.getByRole('button', {name: /^Continue/});
  await next.click();
  await fill({businessDescription: 'Fabricated steel products for projects', productsOffered: 'Structural steel sections', yearsInBusiness: '5'});
  await next.click();
  for (const field of ['pan', 'bankProof']) {
    await page.locator(`#${field}`).setInputFiles({name: `${field}-test.pdf`, mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\nTest fixture only\n%%EOF')});
  }
  const submit = page.getByRole('button', {name: 'Submit Application'});
  healthProbes = 0;
  await submit.click();
  await page.getByText(/could not confirm your application was received/).first().waitFor();
  assert.equal(uploads.length, 1);
  assert.equal(uploads[0].healthProbes, 3, 'No files were sent before the API reported readiness');
  assert.deepEqual(await page.evaluate(() => window.dataLayer), []);
  await submit.click();
  await page.getByText('Mock rejection').first().waitFor();
  assert.equal(uploads.length, 2);
  assert.deepEqual(await page.evaluate(() => window.dataLayer), []);
  await submit.click();
  await page.waitForURL('**/status?email=supplier%40example.test');
  assert.equal(uploads.length, 3);
  assert(uploads.every(({contentType, body}) => contentType.startsWith('multipart/form-data;') && body.includes('pan-test.pdf') && body.includes('bankProof-test.pdf')));
  assert.deepEqual(await page.evaluate(() => window.dataLayer), process.env.VITE_ENABLE_LEAD_EVENTS === 'true' ? [{event: 'supplier_application_accepted'}] : []);
  console.log(`Mobile supplier application passed (events ${process.env.VITE_ENABLE_LEAD_EVENTS === 'true' ? 'enabled' : 'disabled'}).`);

  async function fill(fields) {
    for (const [id, value] of Object.entries(fields)) await page.locator(`#${id}`).fill(value);
  }
} finally {
  try { await browser?.close(); } finally { await server.close(); }
}
