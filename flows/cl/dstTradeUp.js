import { expect, test } from '@playwright/test';
import { addConfiguredProductToClCart } from './qstFlows';
import cl from '../../config/markets/cl';
import services from '../smb/cartServices.cjs';
import evidence from '../../reporting/evidence/evidenceContext';
import contract from '../../utils/clTradeUp.cjs';

function tradeUpConfig(base) {
  if (base.market !== 'CL' || base.environment !== 'S2' ||
      base.cartUrl.href !== 'https://stg2.shop.samsung.com/cl/cart') {
    throw Error('CL_TRADE_UP_S2_SIMULATOR_REQUIRED');
  }
  const config = process.env.CL_QST_SKU || process.env.CL_QST_PDP_URL ? base :
    cl.getClQstConfig({CL_QST_ENVIRONMENT:'S2', CL_QST_SKU:'QN85QN900DGXZS'});
  if (!/^(?:QN|UN)\d{2}[A-Z0-9]+XZS$/.test(config.sku) ||
      config.pdpUrl.href !== new URL('/cl/p/' + config.sku, config.baseUrl).href) {
    throw Error('CL_TRADE_UP_TV_PDP_REQUIRED');
  }
  return config;
}

async function selectDeviceAttribute(dialog, label, value) {
  const button = dialog.getByRole('button', { name: label });
  await expect(button).toBeEnabled({timeout:30000});
  await button.click({timeout:30000});
  const region = dialog.getByRole('region',{name:label});
  const item = region.getByRole('listitem').filter({hasText:value});
  await expect(item).toBeVisible({timeout:30000});
  await item.click({timeout:30000});
  await expect(region).toBeHidden({timeout:15000});
}

async function applyTradeUp(page, dialog, site, before, entryNumber) {
  await test.step('Identify the Samsung TV being recycled and confirm the service', async () => {
    await selectDeviceAttribute(dialog, /^Selecciona tamaño$/i, /^32” ~ 43”$/);
    await selectDeviceAttribute(dialog, /^Selecciona marca$/i, /^Samsung$/i);
    await dialog.getByRole('button',{name:'Continuar',exact:true}).click();
    // The optional serial concerns Select AI cashback, outside this cart test.
    await expect(dialog.getByRole('heading',{name:/número de serie de tu dispositivo \(opcional\)/i})).toBeVisible({timeout:30000});
    await expect(dialog.getByRole('textbox')).toHaveValue('');
    await dialog.locator('button[data-an-la="tradeup2termswrapper:add to cart"]').click();
    await expect(dialog.getByRole('heading',{name:'Revisa tu descuento de reciclaje'})).toBeVisible({timeout:30000});
    await expect(dialog.getByText('Samsung 32” ~ 43”', {exact:true})).toBeVisible();
    await expect(dialog).toContainText(/Descuento Recicla y Ahorra\s*\$[1-9]\d{0,2}(?:\.\d{3})+/);
    const submit = dialog.getByRole('button',{name:'Agregar Descuento',exact:true});
    await expect(submit).toBeDisabled();
    const consent = dialog.getByRole('checkbox',{name:/Samsung Recicla y Ahorra/i});
    await expect(consent).not.toBeChecked();
    await consent.locator('xpath=ancestor::mat-checkbox[1]').locator('.mdc-checkbox').click();
    await expect(consent).toBeChecked();
    await expect(submit).toBeEnabled();
    const writes = [];
    const observe = response => {
      const url = new URL(response.url());
      const path = /^\/tokocommercewebservices\/v2\/([^/]+)\/users\/current\/carts\/([^/]+)\/entries\/(\d+)\/services$/.exec(url.pathname);
      if (response.request().method() === 'POST' &&
          url.origin === 'https://s2-smb-api-cdn.ecom-stg.samsung.com' &&
          path && path[1] === site && (site === 'cl' ||
            (['current',before.code].includes(path[2]) && Number(path[3]) === entryNumber))) {
        writes.push(response.status());
      }
    };
    page.on('response', observe);
    try {
      await submit.click();
      // A hidden overlay alone does not establish that the service was applied.
      await expect.poll(() => writes.length, {timeout:30000}).toBeGreaterThan(0);
      await expect(dialog).toBeHidden({timeout:30000});
      expect(writes).toHaveLength(1);
      expect([200,201,204]).toContain(writes[0]);
    } finally {
      page.off('response', observe);
      await test.info().attach('CL Trade-up service status', {body:JSON.stringify({writes}),contentType:'application/json'});
    }
  });
}

export async function verifyClTradeUp(page, base, info) {
  const config = tradeUpConfig(base);
  const before = await test.step('Add an eligible CL TV to an isolated guest cart', async () => {
    const cart = await addConfiguredProductToClCart(page, config);
    await cart.validateProductInCart();
    return services.readServiceCart(page, config);
  });
  await verifyPreparedClTradeUp(page, config, info, before, () => services.readServiceCart(page, config), 'SAM-24802');
}

export async function verifyPreparedClTradeUp(page, config, info, before, readCart, id) {
  const epp = id === 'SAM-24846';
  const cart = epp ? 'https://stg2.shop.samsung.com/cl/multistore/alianzas/alianzas/cart' : 'https://stg2.shop.samsung.com/cl/cart';
  if ((!epp && id !== 'SAM-24802') || !info.title.startsWith(id + ' ') || config.cartUrl.href !== cart ||
      (epp && (!before.code || config.program !== 'alianzas'))) throw Error('CL_TRADE_UP_CART_SCOPE_REQUIRED');
  await expect(page).toHaveURL(cart);
  const source = contract.verifyOffer(before, config.sku);
  const dialog = page.getByRole('dialog');
  await test.step('Open the native Trade-up offer on the TV', async () => {
    // CL localizes both Trade-in and Trade-up as "Recicla y Ahorra".
    const add = page.getByRole('main').locator('button[data-an-la="add service:trade-up"]');
    await expect(add).toBeEnabled({timeout:30000});
    await add.click();
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('heading',{name:'Recicla tu producto',exact:true})).toBeVisible({timeout:30000});
  });
  try {
    await applyTradeUp(page, dialog, epp ? 'alianzas' : 'cl', before, source.entryNumber);
  } catch (error) {
    if (await dialog.isVisible()) {
      await info.attach('CL Trade-up dialog before leaving the cart', {
        body: await dialog.screenshot({animations:'disabled',mask:[dialog.getByRole('textbox')]}),
        contentType:'image/png',
      });
    }
    throw error;
  }
  await test.step('Verify the linked Trade-up after reload and its dedicated removal control', async () => {
    const after = await readCart();
    if (epp && after.code !== before.code) throw Error('CL_TRADE_UP_CART_CHANGED');
    const serviceSummary = service => ({
      kind: service.serviceType, quantity: service.quantity,
      sku: service.serviceProduct?.code, parentSku: service.orderEntry?.product?.code,
      parentIndex: service.orderEntry?.entryNumber,
    });
    await info.attach('CL TV linked service evidence', {
      body: JSON.stringify({
        offer: 'tradeup', applied: after.hasTradeUp,
        external: after.externalServiceEntries?.map(serviceSummary),
        entries: after.entries?.map(entry => ({
          sku: entry.product?.code, quantity: entry.quantity, index: entry.entryNumber,
          services: entry.selectedAddedServices?.map(serviceSummary),
        })),
      }),
      contentType: 'application/json',
    });
    const proof = contract.verifyService(before, after, config.sku);
    const remove = page.getByRole('main').getByRole('button', {name:'Eliminar Recicla y Ahorra',exact:true});
    await expect(remove).toBeVisible({timeout:30000});
    await expect(remove).toBeEnabled();
    await info.attach('CL TV Trade-up removal control', {
      body: await remove.screenshot({animations:'disabled'}), contentType:'image/png',
    });
    evidence.recordBusinessEvidence(info, {
      market:'CL', store:epp ? 'EPP' : 'BASE_STORE', suite:'DST', zephyrId:id,
      identity:epp ? 'registered' : 'guest', ...proof, removeControlVisible:true,
    });
  });
}
