import { test, expect } from './mx.auth.fixture';
import { mxQstCart, openMxService, openMxQstPdp } from '../../qst/base-store/mxQstFlows';
import ProductPage from '../../../../../pages/ProductPage';
import mxCartReadback from '../../../../../utils/mxCartReadback.cjs';
import evidence from '../../../../../reporting/evidence/evidenceContext';

test('SAM-24983 @dst @mx @base-store @p2 @registered - Add Galaxy Canje and verify the removal control', async ({ page, mxConfig }, info) => {
  const sku = process.env.MX_QST_SKU || process.env.MX_SMOKE_SKU || 'SM-F956BDBMLTM';
  const cfg = { ...mxConfig, sku, pdpUrl: new URL('/mx/p/' + sku, mxConfig.baseUrl) };
  expect(cfg.cartUrl.href).toBe('https://stg2.shop.samsung.com/mx/cart');
  const cart = mxQstCart(page, cfg);
  const main = page.getByRole('main');
  const remove = main.getByRole('button', { name: 'Remove Galaxy Canje', exact: true });
  await test.step('Add the eligible device to an empty registered cart', async () => {
    const { productEntries } = await cart.loadMxCartState();
    if (productEntries.length) throw Error('BLOCKED: SAM-24983 requires an empty MX test cart. Existing entries preserved.');
    await openMxQstPdp(page, cfg);
    const product = new ProductPage(page, {
      cartReadback: mxCartReadback.readMxCartSku, reuseLoadedPdp: true,
      setupUrl: cfg.bootstrapUrl.href, sku, pdpUrl: cfg.pdpUrl.href, cartUrl: cfg.cartUrl.href,
    });
    await product.addConfiguredPdpToCart({ waitForCartMutation: true });
    await expect(main.getByText(sku, { exact: true })).toBeVisible({ timeout: 30000 });
    await expect(remove).toHaveCount(0);
  });
  const dialog = page.getByRole('dialog').filter({ visible: true });
  const next = dialog.getByRole('button', { name: 'Continuar', exact: true });
  await test.step('Select Samsung Galaxy A01 Core and confirm its condition', async () => {
    await openMxService(page, 'Galaxy Canje');
    await dialog.getByText('Samsung', { exact: true }).filter({ visible: true }).click();
    await dialog.getByText('GALAXY A01 CORE', { exact: true }).click();
    await dialog.getByRole('region', { name: 'Seleccione la capacidad' }).getByText('16GB', { exact: true }).click();
    await dialog.getByText('Red', { exact: true }).click();
    await next.click();
    await expect(dialog).toContainText(/Samsung\s*\|\s*GALAXY A01 CORE\s*\|\s*16GB\s*\|\s*Red/i);
    const yes = dialog.locator('label.condition-radio__button').filter({ hasText: /^\s*S[ií]\s*$/i });
    await yes.click();
    await expect(yes.locator('input')).toBeChecked();
    await next.click();
  });
  await test.step('Validate the staging IMEI and apply Galaxy Canje once', async () => {
    const imei = dialog.getByRole('textbox');
    await imei.fill('517295184717843');
    await imei.blur();
    await expect(dialog.getByText(/El IMEI es válido/i)).toBeVisible();
    await dialog.locator('mat-checkbox .mdc-checkbox').click();
    await expect(dialog.locator('mat-checkbox input')).toBeChecked();
    await expect(next).toBeEnabled();
    const events = [];
    const observe = response => {
      const url = new URL(response.url());
      if (url.hostname !== 's2-smb-api-cdn.ecom-stg.samsung.com' || !url.pathname.includes('/mx/')) return;
      const operation = url.pathname.split('/').filter(p => /^(?:tradein|trade-in|tradeinservice|addtradein|services|entries|current|cart|carts|validate|update)$/i.test(p));
      events.push({ method:response.request().method(), operation, status:response.status() });
    };
    page.on('response', observe);
    try {
      await next.click();
      await expect(dialog).toHaveCount(0, { timeout: 30000 });
      const failure = main.getByRole('alert').filter({ hasText:/Something went wrong|Ocurrió un error/i });
      await expect(remove.or(failure).first()).toBeVisible({ timeout:30000 });
      if (await failure.isVisible()) {
        await info.attach('Galaxy Canje error on cart', { body:await main.screenshot({ mask:[main.locator('input,iframe')] }), contentType:'image/png' });
        throw Error('MX Galaxy Canje returned an error on the registered cart.');
      }
    } finally {
      page.off('response', observe);
      await info.attach('Galaxy Canje HTTP status', { body:JSON.stringify(events), contentType:'application/json' });
    }
  });
  await test.step('Check the applied trade-in, amount and visible delete icon on the original cart line', async () => {
    await expect(main.getByText(sku, { exact: true })).toBeVisible();
    await expect(main).toContainText(/Samsung\s*\|\s*GALAXY A01 CORE\s*\|\s*16GB\s*\|\s*Red/i);
    await expect(main).toContainText('Tu Galaxy Canje se ha aplicado con éxito');
    await expect(main).toContainText('Galaxy Canje Aplicado');
    const lineCredit = /Tu Galaxy Canje se ha aplicado con éxito\.?\s*-\s*(\$[\d,]+\.\d{2})/i;
    await expect(main).toContainText(lineCredit);
    const credit = (await main.innerText()).match(lineCredit)[1];
    expect(Number(credit.slice(1).replace(/,/g, ''))).toBeGreaterThan(0);
    await expect(main).toContainText(credit + ' por valor de Galaxy Canje han sido aplicados');
    await expect(main.getByText('- ' + credit, { exact: true }).filter({ visible: true })).toHaveCount(2);
    await expect(remove).toBeVisible();
    await expect(remove).toBeEnabled();
    await info.attach('Galaxy Canje applied on cart', { body: await main.screenshot({ animations: 'disabled', mask: [main.locator('input,iframe')] }), contentType: 'image/png' });
    evidence.recordBusinessEvidence(info, { market:'MX', store:'BASE_STORE', suite:'DST', zephyrId:'SAM-24983', sku, credit, currency:'MXN', removalControl:true });
  });
});
