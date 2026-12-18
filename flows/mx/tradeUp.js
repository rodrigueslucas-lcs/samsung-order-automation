import { prepareEcoRenueva } from './cartTrade';
import { expect, test } from '@playwright/test';
import ProductPage from '../../pages/ProductPage';
import mx from '../../utils/mxConfig';
import mxCartReadback from '../../utils/mxCartReadback.cjs';
import addresses from '../../utils/dstAddressContracts.cjs';
import contracts from '../../utils/tvTradeUp.cjs';

const contract = contracts.tradeUpContract('MX');
const store = { market: 'MX', store: 'BASE_STORE' };

export function mxTradeUpConfig(env = process.env) {
  const config = mx.getMxConfig({
    ...env,
    MX_QST_SKU: env.MX_QST_SKU || env.MX_SMOKE_SKU || 'QN85QN85BAFXZX',
  });
  const { root } = addresses.addressScope(config, store);
  if (!contract.isTvSku(config.sku) || root.href !== root.origin + '/mx/' ||
      config.bootstrapUrl.href !== root.origin + '/getcookie.html' ||
      config.cartUrl.href !== root.href + 'cart' ||
      config.pdpUrl.href !== root.href + 'p/' + config.sku) {
    throw Error('MX_TRADE_UP_STAGING_TV_REQUIRED');
  }
  return config;
}

async function readCart(page, config) {
  const reader = addresses.watchAddressReads(page, config, store);
  try {
    await page.goto(config.cartUrl.href, { waitUntil: 'domcontentloaded', timeout: 60000 });
    return await reader.read('cart');
  } finally {
    reader.stop();
  }
}

async function addTv(page, config, scope) {
  // The bootstrap home can finish its own user request during navigation.
  // Only a request started by the TV PDP can establish the cart identity.
  const [request] = await Promise.all([
    page.waitForRequest(candidate => {
      const url = new URL(candidate.url());
      return candidate.method() === 'GET' && url.origin + url.pathname === scope.api.slice(0, -1) &&
        candidate.frame() === page.mainFrame() && candidate.frame().url() === config.pdpUrl.href;
    }, { timeout: 30000 }),
    page.goto(config.pdpUrl.href, { waitUntil: 'domcontentloaded', timeout: 60000 }),
  ]);
  const identity = await request.response();
  if (identity?.status() !== 200 || (await identity.json()).uid !== 'anonymous') {
    throw Error('MX_TRADE_UP_GUEST_REQUIRED');
  }
  await expect(page).toHaveURL(config.pdpUrl.href);
  await expect(page.getByText(config.sku, { exact: true }).first()).toBeVisible({ timeout: 30000 });
  const product = new ProductPage(page, {
    sku: config.sku, setupUrl: config.bootstrapUrl.href,
    pdpUrl: config.pdpUrl.href, cartUrl: config.cartUrl.href,
    reuseLoadedPdp: true, cartReadback: mxCartReadback.readMxCartSku, productNamePattern: null,
  });
  await product.addConfiguredPdpToCart({ waitForCartMutation: true });
  await expect(page.getByText(config.sku, { exact: true }).first()).toBeVisible({ timeout: 30000 });
  const before = await readCart(page, config);
  contract.verifyOffer(before, config.sku);
  const offer = page.getByRole('main').locator('button[data-an-la="add service:trade-up"]');
  await expect(offer).toBeEnabled({ timeout: 30000 });
  await offer.click();
  return before;
}

async function submitService(page, scope, dialog, submit, info) {
  const writes = [];
  const observe = response => {
    const url = new URL(response.url());
    if (response.request().method() === 'POST' && url.origin === new URL(scope.api).origin &&
        /^\/tokocommercewebservices\/v2\/mx\/users\/current\/carts\/[^/]+\/entries\/\d+\/services$/.test(url.pathname)) {
      writes.push(response.status());
    }
  };
  page.on('response', observe);
  try {
    await submit.click();
    await expect.poll(() => writes.length, { timeout: 30000 }).toBeGreaterThan(0);
    await expect(dialog).toBeHidden({ timeout: 30000 });
    expect(writes).toHaveLength(1);
    expect([200, 201, 204]).toContain(writes[0]);
  } finally {
    page.off('response', observe);
    await info.attach('MX Trade-up service response', {
      body: JSON.stringify({ writes }), contentType: 'application/json',
    });
  }
}

export async function verifyMxTradeUp(page, config, info) {
  const scope = addresses.addressScope(config, store);
  const before = await test.step('Verify guest, add the TV and open its native Trade-up offer',
    () => addTv(page, config, scope));
  const dialog = page.getByRole('dialog');
  const submit = await prepareEcoRenueva(dialog);
  await test.step('Apply the reviewed TV service to the guest cart once', async () => {
    await submitService(page, scope, dialog, submit, info);
  });
  return test.step('Verify the persisted Trade-up and its dedicated delete control', async () => {
    const after = await readCart(page, config);
    const proof = contract.verifyService(before, after, config.sku);
    const remove = page.getByRole('main').getByRole('button', { name: /^(?:Remove|Eliminar) Eco Renueva$/i });
    await expect(remove).toBeVisible({ timeout: 30000 });
    await expect(remove).toBeEnabled();
    await remove.scrollIntoViewIfNeeded();
    await info.attach('MX TV and Eco Renueva after cart reload', {
      body: await page.screenshot({ animations: 'disabled' }), contentType: 'image/png',
    });
    await info.attach('MX Eco Renueva removal control', {
      body: await remove.screenshot({ animations: 'disabled' }), contentType: 'image/png',
    });
    return { ...proof, removeControlVisible: true };
  });
}
