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

async function selectAttribute(dialog, label, value) {
  await dialog.getByRole('button', { name: label, exact: true }).click();
  const region = dialog.getByRole('region', { name: label, exact: true });
  const option = region.getByRole('listitem').filter({ hasText: value });
  await expect(option).toBeVisible({ timeout: 30000 });
  await option.click();
  await expect(region).toBeHidden();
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
  await test.step('Identify the TV to recycle in Eco Renueva', async () => {
    await expect(dialog).toContainText(/Recicla tu televisor antiguo.*Eco Renueva/i, { timeout: 30000 });
    // Other Eco Renueva categories include fridges and washers. Only select a TV size.
    await selectAttribute(dialog, 'Selecciona tu producto', /^58” o más$/);
    await selectAttribute(dialog, 'Selecciona la marca', /^Samsung$/i);
    await dialog.getByRole('button', { name: 'Continuar', exact: true }).click();
    const condition = dialog.getByRole('heading', { name: /dispositivo est[aá] en buenas condiciones/i });
    const selectAi = dialog.getByRole('heading', { name: /Ingresa el número de serie de tu producto/i });
    // The optional campaign may precede or follow the TV assessment.
    // Visit each step at most once and wait for the actual review checkbox.
    const review = dialog.getByRole('checkbox');
    const seen = new Set();
    for (let step = 0; step < 2; step++) {
      await expect(condition.or(selectAi).or(review)).toBeVisible({ timeout: 30000 });
      if (await review.isVisible()) break;
      if (await condition.isVisible()) {
        if (seen.has('condition')) throw Error('MX_TRADE_UP_REPEATED_ASSESSMENT');
        seen.add('condition');
        await expect(dialog.getByRole('heading', { name: 'Samsung 58” o más' })).toBeVisible();
        await expect(dialog).toContainText(/Descuento Eco Renueva\s*\$[1-9]/);
        const next = dialog.getByRole('button', { name: 'Continuar', exact: true });
        await expect(next).toBeDisabled();
        await dialog.getByText('Sí', { exact: true }).click();
        await expect(next).toBeEnabled();
        await next.click();
        await expect(condition).toBeHidden({ timeout: 30000 });
      } else {
        if (seen.has('campaign')) throw Error('MX_TRADE_UP_REPEATED_CAMPAIGN');
        seen.add('campaign');
        await expect(selectAi).toBeVisible();
        await expect(dialog).toContainText(/cashback con Select AI/i);
        await expect(dialog.getByRole('textbox')).toHaveValue('');
        await dialog.getByRole('button', { name: 'Agregar descuento', exact: true }).click();
        await expect(selectAi).toBeHidden({ timeout: 30000 });
      }
    }
    await expect(review).toBeVisible({ timeout: 30000 });
  });
  await test.step('Apply the reviewed TV service to the guest cart once', async () => {
    await expect(dialog).toContainText(/Samsung\s+58” o más/i, { timeout: 30000 });
    await expect(dialog).toContainText(/Eco Renueva/i);
    await expect(dialog).toContainText(/condiciones/i);
    const consent = dialog.getByRole('checkbox');
    await expect(consent).toHaveCount(1);
    const submit = dialog.getByRole('button', { name: /^Agregar(?: descuento)?$/i });
    if (!await consent.isChecked()) {
      await consent.locator('xpath=ancestor::mat-checkbox[1]').locator('.mdc-checkbox').click();
    }
    await expect(consent).toBeChecked();
    await expect(submit).toBeEnabled();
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
