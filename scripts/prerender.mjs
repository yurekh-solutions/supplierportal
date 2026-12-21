import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const project = fileURLToPath(new URL('../', import.meta.url));
const dist = resolve(project, 'dist');
const site = 'https://ritzyardseller.com';
const routes = ['/', '/onboarding', '/sell-steel-products-online', '/sell-building-materials-online', '/terms-of-service', '/privacy-policy'];
const pageFile = (path) => path === '/' ? 'index.html' : `${path.slice(1)}.html`;
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.xml': 'application/xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.webp': 'image/webp' };
const vercel = JSON.parse(await readFile(join(project, 'vercel.json'), 'utf8'));

export async function launchBrowser() {
  if (process.env.SEO_CHROMIUM_PATH) return chromium.launch({executablePath: process.env.SEO_CHROMIUM_PATH});
  if (process.platform === 'linux') {
    const {default: bundled} = await import('@sparticuz/chromium');
    return chromium.launch({args: bundled.args, executablePath: await bundled.executablePath()});
  }
  if (process.platform === 'win32' && !existsSync(chromium.executablePath())) {
    return chromium.launch({channel: 'msedge'});
  }
  return chromium.launch();
}

function routeMatches(pattern, path) {
  // The checked-in fallback rules only use single segments and named alternations.
  return new RegExp(`^${pattern.replace(/:\w+(\([^)]*\))?/g, (_, group) => group || '[^/]+')}$`, 'i').test(path);
}

export async function serveDist({capture = false, directory = dist} = {}) {
  const rawShell = capture ? await readShell(directory) : null;
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, site);
      const path = decodeURIComponent(url.pathname).replace(/\/+$/, '') || '/';
      let file = resolve(directory, `.${path}`);
      if (file !== directory && !file.startsWith(directory + sep)) return res.writeHead(404).end();
      if (capture && !extname(path)) return res.writeHead(200, {'Content-Type': mime['.html']}).end(rawShell);
      if (vercel.rewrites.some(({source}) => routeMatches(source, path))) file = join(directory, 'spa-shell.html');
      else if (!extname(path)) file = join(directory, pageFile(path));
      const body = await readFile(file).catch(() => null);
      if (!body) return res.writeHead(404, {'Content-Type': mime['.html']}).end(await readFile(join(directory, '404.html')));
      res.writeHead(200, {'Content-Type': mime[extname(file)] || 'application/octet-stream'}).end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise((done, fail) => server.once('error', fail).listen(0, '127.0.0.1', done));
  return { origin: `http://127.0.0.1:${server.address().port}`, close: () => { server.closeAllConnections(); return new Promise((done) => server.close(done)); } };
}

async function readShell(directory) {
  const shell = join(directory, 'spa-shell.html');
  return readFile(existsSync(shell) ? shell : join(directory, 'index.html'));
}

export async function openBuiltPage(page, url) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await page.goto(url, {waitUntil: 'domcontentloaded'});
    } catch (error) {
      if (attempt >= 2 || !/ERR_NETWORK_IO_SUSPENDED|ERR_CONNECTION_RESET/.test(error.message)) throw error;
      await new Promise((done) => setTimeout(done, 500 * (attempt + 1)));
    }
  }
}

async function prerender() {
  const server = await serveDist({capture: true});
  let browser;
  try {
    browser = await launchBrowser();
    const context = await browser.newContext({locale: 'en-IN', viewport: {width: 1280, height: 900}, reducedMotion: 'reduce', serviceWorkers: 'block'});
    await context.addInitScript(() => {
      window.__RITZYARD_PRERENDER__ = true;
      let state = 2026;
      Math.random = () => ((state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 2 ** 32);
    });
    await context.route('**/*', (route) => route.request().url().startsWith(`${server.origin}/`) && route.request().method() === 'GET' && ['document', 'script', 'stylesheet'].includes(route.request().resourceType()) ? route.continue() : route.abort());
    const shell = await readShell(dist);
    await writeFile(join(dist, 'spa-shell.html'), shell);
    const titles = new Map();
    const page = await context.newPage();
    for (const path of [...routes, '/_seo-not-found']) {
      const missing = path === '/_seo-not-found';
      await openBuiltPage(page, server.origin + path);
      await page.waitForFunction((pathname) => document.head.dataset.seoReady === pathname, path, {timeout: 15000});
      const output = await page.evaluate(() => {
        delete document.head.dataset.seoReady;
        document.querySelectorAll('script').forEach((script) => {
          if (script.type !== 'application/ld+json' && !script.getAttribute('src')?.startsWith('/assets/')) script.remove();
        });
        return {
          html: `<!doctype html>\n${document.documentElement.outerHTML}`,
          title: document.title,
          description: document.querySelector('meta[name="description"]')?.content,
          canonical: [...document.querySelectorAll('link[rel="canonical"]')].map((link) => link.href),
          robots: document.querySelector('meta[name="robots"]')?.content,
          content: document.getElementById('root').textContent.trim(),
          headings: [...document.querySelectorAll('#root h1, #root h2, #root [role="heading"]')].map((node) => node.textContent.trim()).filter(Boolean),
          schema: [...document.querySelectorAll('script[type="application/ld+json"]')].map((node) => JSON.parse(node.textContent)),
        };
      });
      assert(output.content.length >= (missing ? 20 : 50) && output.headings.length, `${path}: expected crawlable content with a heading`);
      if (missing) {
        assert.match(output.robots, /noindex/);
      } else {
        assert.deepEqual(output.canonical, [site + path], `${path}: canonical mismatch`);
        assert(!output.robots.includes('noindex') && output.description?.trim(), `${path}: indexability or description missing`);
        assert(!titles.has(output.title), `${path}: duplicate title with ${titles.get(output.title)} (${output.title})`);
        titles.set(output.title, path);
        assert(output.schema.every((data) => data['@context'] === 'https://schema.org' && (data['@type'] || data['@graph'])), `${path}: invalid structured data`);
      }
      await writeFile(join(dist, missing ? '404.html' : pageFile(path)), output.html);
    }
    const xml = routes.map((path) => `  <url><loc>${site}${path}</loc></url>`).join('\n');
    await writeFile(join(dist, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${xml}\n</urlset>\n`);
    console.log(`Prerendered and checked ${routes.length} indexable supplier pages.`);
  } finally {
    try { await browser?.close(); } finally { await server.close(); }
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await prerender();
