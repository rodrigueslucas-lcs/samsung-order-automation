import { expect, test } from '@playwright/test';
import contracts from '../../utils/tvTradeUp.cjs';
import addresses from '../../utils/dstAddressContracts.cjs';
import co from '../../config/markets/co';

const contract = contracts.tradeUpContract('CO');

async function readCart(page, config) {
  const reader = addresses.watchAddressReads(page, config, {market:'CO',store:'BASE_STORE'});
  try {
    await page.goto(config.cartUrl.href, { waitUntil: 'domcontentloaded', timeout: 60000 });
    return await reader.read('cart');
  } finally {
    reader.stop();
  }
}

export async function verifyCoTradeUp(page, base, info, add) {
  const defaultTv = base.environment === 'S1' ? 'QN65QN85BAKXZL' : 'UN65DU8200KXZL';
  const config = !process.env.CO_QST_SKU && !process.env.CO_QST_PDP_URL
    ? co.getCoQstConfig({...process.env, CO_QST_ENVIRONMENT:base.environment, CO_QST_SKU:defaultTv}) : base;
  const scope = addresses.addressScope(config, {market:'CO',store:'BASE_STORE'});
  if (config.cartUrl.href !== new URL('cart', scope.root).href ||
      !/^(UN|QN)\d{2}[A-Z0-9]+XZL$/.test(config.sku) ||
      config.pdpUrl.href !== new URL('/co/p/' + config.sku, config.baseUrl).href) {
    throw Error('CO_TRADE_UP_TV_REQUIRED');
  }
  const main = page.getByRole('main');
  const before = await test.step('Add an eligible TV and check its native Trade-up offer', async () => {
    await add(page, config);
    const source = await readCart(page, config);
    try {
      contract.verifyOffer(source, config.sku);
    } catch (error) {
      const services = source.entries?.[0]?.availableServices;
      if (config.environment !== 'S1' || error.message !== 'CO_TRADE_UP_OFFER_REQUIRED' ||
          !Array.isArray(services) || !services.every(item => item?.serviceCategory?.code)) throw error;
      await expect(main.getByText(config.sku, { exact: true }).first()).toBeVisible();
      await expect(main.locator('button[data-an-la="add service:trade-up"]')).toHaveCount(0);
      await info.attach('CO S1 TV services', {
        body: JSON.stringify({ sku: config.sku, categories: services.map(item => item.serviceCategory.code) }),
        contentType: 'application/json',
      });
      test.skip(true, 'CO S1 Trade-up is BLOCKED by known defect SAM-25148: no Trade-up offer for the verified TV in cart.');
      throw error;
    }
    return source;
  });
  return verifyPreparedCoTradeUp(page, config, info, before, () => readCart(page, config));
}

export async function verifyPreparedCoTradeUp(page, config, info, before, reload, programme = null) {
  const main = page.getByRole('main');
  const source = contract.verifyOffer(before, config.sku);
  const scope = addresses.addressScope(config, {market:'CO',store:programme ? 'EPP' : 'BASE_STORE'});
  if (programme) programme.assertScope(config, info, 'SAM-24936');
  await test.step('Open the native Eco Renueva offer for this TV', async () => {
    const offer = main.locator('button[data-an-la="add service:trade-up"]');
    await expect(offer).toBeEnabled({timeout:30000});
    await offer.click();
  });
  const dialog = page.getByRole('dialog');
  await test.step('Select size and brand on the Eco Renueva TV form', async () => {
    await expect(dialog).toContainText(/Entrega tu viejo televisor/i, {timeout:30000});
    await dialog.getByText('Seleccionar el Tamaño', {exact:true}).click();
    await dialog.getByText('Cualquiera', {exact:true}).filter({visible:true}).click();
    await dialog.getByText('Selecciona la marca de tu Televisor', {exact:true}).click();
    await dialog.getByText('Samsung Select AI', {exact:true}).filter({visible:true}).click();
    await dialog.getByRole('button', {name:'Continuar',exact:true}).click();
  });
  await test.step('Accept the Eco Renueva terms and apply the selected TV service once', async () => {
    await expect(dialog).toContainText('Samsung Select AI Cualquiera', {timeout:30000});
    await expect(dialog).toContainText('Eco Renueva');
    const submit = dialog.getByRole('button', {name:'Agregar',exact:true});
    const consent = dialog.getByRole('checkbox');
    await expect(consent).toHaveCount(1);
    await expect(dialog).toContainText(/Acepto las condiciones de este beneficio/i);
    if (!await consent.isChecked()) {
      await consent.locator('xpath=ancestor::mat-checkbox[1]').locator('.mdc-checkbox').click({timeout:10000});
    }
    await expect(consent).toBeChecked();
    await expect(submit).toBeEnabled();
    const writes = [];
    const observe = response => {
      const url = new URL(response.url());
      const path = url.origin + url.pathname;
      if (response.request().method() !== 'POST' || !path.startsWith(scope.api)) return;
      const match = /^carts\/([^/]+)\/entries\/(\d+)\/services$/.exec(path.slice(scope.api.length));
      if (match && (!programme || programme.matchesService(match[1], match[2], before, source))) {
        writes.push(response.status());
      }
    };
    page.on('response', observe);
    try {
      await submit.click();
      await expect(dialog).toBeHidden({timeout:30000});
      await expect.poll(() => writes.length, {timeout:15000}).toBe(1);
      expect([200,201,204]).toContain(writes[0]);
    } finally {
      page.off('response', observe);
      await info.attach('CO Trade-up service response', {body:JSON.stringify({writes}),contentType:'application/json'});
    }
  });
  return test.step('Verify the persisted TV attachment and its own delete control', async () => {
    const after = await reload();
    if (programme && after.code !== before.code) throw Error('CO_EPP_TRADE_UP_CART_CHANGED');
    const proof = contract.verifyService(before, after, config.sku);
    const remove = main.getByRole('button', {name:/^(?:Remove|Eliminar) ECO RENUEVA$/i});
    await expect(remove).toBeVisible({timeout:30000});
    await expect(remove).toBeEnabled();
    await info.attach('CO Eco Renueva removal control', {
      body:await remove.screenshot({animations:'disabled'}),contentType:'image/png',
    });
    return {...proof, removeControlVisible:true};
  });
}
