// Run against the built Supplier Portal. API calls are intercepted; no live services are used.
import assert from 'node:assert/strict';
import { launchBrowser, serveDist } from './prerender.mjs';

const products = [
  { _id: 'bars', name: 'Fixture bars', category: 'Steel', status: 'active' },
  { _id: 'other', name: 'Other SKU', category: 'Steel', status: 'active' },
];
const stock = (id, onHand, reserved) => ({
  _id: id, __v: 0, sku: id.toUpperCase(), productId: products.find((p) => p._id === id), status: 'active', reconciledAt: '2026-01-01',
  stock: { currentQuantity: onHand, reservedQuantity: reserved, availableQuantity: onHand - reserved, unit: 'bars', reorderPoint: 5 },
  alerts: { outOfStockAlert: false, lowStockAlert: false }, movements: [],
});
const rows = [stock('other', 200, 0)];
const order = {
  _id: 'fixture-order', productName: 'Fixture bars', customerName: 'Fixture buyer', customerPhone: '9000000000', status: 'pending',
  totalAmount: 500, deliveryAddress: 'Pune', createdAt: '2026-01-01',
  lines: [{ _id: 'line-bars', productName: 'Fixture bars', sku: 'BARS', unit: 'bars', orderedQuantity: 35, shippedQuantity: 0, cancelledQuantity: 0 }],
};
const line = order.lines[0];
let hasOrder = false;
let dispatchBody;
const setBalance = (onHand, reserved) => { rows[1] = stock('bars', onHand, reserved); };
const server = await serveDist({ capture: true });
let browser;
try {
  browser = await launchBrowser();
  const page = await browser.newPage({ serviceWorkers: 'block', reducedMotion: 'reduce' });
  page.setDefaultTimeout(15000);
  await page.addInitScript(() => {
    localStorage.setItem('hasVisitedBefore', 'true');
    localStorage.setItem('preferredLanguage', 'en');
    localStorage.setItem('supplierToken', 'fixture');
  });
  await page.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === server.origin) return route.continue();
    const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET,POST,PUT,OPTIONS', 'Access-Control-Allow-Headers': 'authorization,content-type' };
    const json = (data) => route.fulfill({ headers, json: { success: true, data } });
    const method = request.method();
    if (!url.pathname.startsWith('/api/')) return route.abort();
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (url.pathname === '/api/products/my-products') return json(products);
    if (url.pathname === '/api/inventory' && method === 'GET') return json(rows);
    if (url.pathname === '/api/inventory' && method === 'POST') {
      assert.deepEqual(request.postDataJSON(), { productId: 'bars', sku: 'BARS', stock: { currentQuantity: 120, unit: 'bars', reorderPoint: 5 } });
      setBalance(120, 0);
      return json(rows[1]);
    }
    if (url.pathname === '/api/orders/supplier') return json(hasOrder ? [order] : []);
    if (url.pathname === '/api/orders/fixture-order/status' && method === 'PUT') {
      order.status = request.postDataJSON().status;
      return json(order);
    }
    if (url.pathname === '/api/orders/fixture-order/fulfillment' && method === 'POST') {
      const body = request.postDataJSON();
      assert.match(body.operationId, /^[a-f0-9-]{36}$/);
      if (body.action === 'dispatch') {
        assert.deepEqual(body.lines, [{ lineId: 'line-bars', quantity: 20 }]);
        assert.equal(body.trackingNumber, 'FIXTURE-TRACKING');
        if (!dispatchBody) {
          dispatchBody = body;
          line.shippedQuantity = 20;
          order.status = 'processing';
          order.trackingNumber = body.trackingNumber;
          setBalance(100, 15);
          return route.abort();
        }
        assert.deepEqual(body, dispatchBody);
      } else {
        assert.equal(body.action, 'cancel-remaining');
        line.cancelledQuantity = 15;
        order.status = 'shipped';
        setBalance(100, 0);
      }
      return json(order);
    }
    return route.abort();
  });
  const inventory = async () => {
    await page.goto(`${server.origin}/automation/smart-inventory`);
    await page.getByRole('heading', { name: 'Smart Inventory' }).waitFor();
  };
  const orders = async () => { await page.goto(`${server.origin}/orders`); };
  const verifyBalances = async (expected) => {
    await page.getByRole('heading', { name: 'Fixture bars' }).waitFor();
    const records = page.getByRole('region', { name: /Stock records/ });
    const actual = await records.locator('dl').evaluateAll((lists) => lists.map((list) => [...list.querySelectorAll('dd')].slice(0, 3).map((field) => field.textContent)));
    assert.deepEqual(actual, [['200 bars', '0 bars', '200 bars'], expected.map((value) => `${value} bars`)]);
  };

  await inventory();
  await page.getByRole('combobox', { name: /^Product/ }).selectOption('bars');
  await page.getByLabel('SKU (optional)').fill('BARS');
  await page.getByLabel('Opening on-hand count').fill('120');
  await page.getByRole('combobox', { name: /^Stock unit/ }).selectOption('bars');
  await page.getByLabel('Reorder point', { exact: true }).fill('5');
  await page.getByRole('button', { name: 'Save opening count' }).click();
  await verifyBalances([120, 0, 120]);

  hasOrder = true;
  setBalance(120, 35);
  await inventory();
  await verifyBalances([120, 35, 85]);
  await orders();
  await page.getByRole('button', { name: 'Accept order' }).click();
  await page.getByLabel('Dispatch Fixture bars (bars)').fill('20');
  await page.getByLabel('Tracking number').fill('FIXTURE-TRACKING');
  await page.getByRole('button', { name: 'Record dispatch' }).click();
  await page.getByRole('button', { name: 'Retry unconfirmed stock action' }).click();
  await page.getByText('Partially dispatched', { exact: true }).waitFor();
  await inventory();
  await verifyBalances([100, 15, 85]);

  await orders();
  await page.getByRole('button', { name: 'Cancel remaining' }).click();
  await page.getByRole('button', { name: 'Confirm cancellation' }).click();
  await page.getByRole('button', { name: 'Mark as delivered' }).waitFor();
  await inventory();
  await verifyBalances([100, 0, 100]);
  await orders();
  await page.getByRole('button', { name: 'Mark as delivered' }).click();
  await page.getByText('Order status: Delivered.', { exact: true }).waitFor();
  await inventory();
  await verifyBalances([100, 0, 100]);
  console.log('Supplier Portal rendered all PDF balances, retried dispatch, and kept the unrelated SKU unchanged (mock API).');
} catch (error) {
  console.error(await browser?.contexts()[0]?.pages()[0]?.locator('main').innerText({ timeout: 1000 }).catch(() => 'Portal content was not available.'));
  throw error;
} finally {
  try { await browser?.close(); } finally { await server.close(); }
}