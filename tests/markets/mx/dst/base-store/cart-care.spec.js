import { test, expect } from '@playwright/test';
import { withDstGuestScenario } from '../../../../../flows/smb/dstGuestRewards';
import { openMxQstPdp, openMxService } from '../../../mx/qst/base-store/mxQstFlows';
import ProductPage from '../../../../../pages/ProductPage';
import mxCartReadback from '../../../../../utils/mxCartReadback.cjs';
import mxConfig from '../../../../../utils/mxConfig';

test('SAM-24984 @dst @mx @base-store @p2 @guest - Add Samsung Care+ from Cart and verify the delete control', async ({ browser }, info) => {
  test.setTimeout(360000);
  await withDstGuestScenario(browser, info, 'MX', 'SAM-24984', async (page, base) => {
    const explicit = process.env.MX_QST_SKU || process.env.MX_SMOKE_SKU || process.env.MX_SMOKE_PDP_URL;
    const config = base.environment === 'S2' && !explicit
      ? mxConfig.getMxConfig({ ...process.env, MX_QST_SKU: 'SM-F956BDBMLTM' }) : base;
    const sku = config.sku;
    const main = page.getByRole('main');
    await openMxQstPdp(page, config);
    const pdpOffers = await main.getByText(/Samsung Care\+/i).filter({ visible: true }).count();
    await info.attach('pdp-service-visibility', { contentType: 'application/json', body: JSON.stringify({ sku, pdpOffers }) });
    const product = new ProductPage(page, {
      cartReadback: mxCartReadback.readMxCartSku, reuseLoadedPdp: true, setupUrl: config.bootstrapUrl.href, sku,
      pdpUrl: config.pdpUrl.href, cartUrl: config.cartUrl.href,
    });
    await product.addConfiguredPdpToCart({ waitForCartMutation: true });
    await expect(main.getByText(sku, { exact: true })).toBeVisible({ timeout: 60000 });
    const api = 'https://' + config.environment.toLowerCase() + '-smb-api-cdn.ecom-stg.samsung.com';
    const observe = (method, path) => page.waitForResponse(response => {
      const url = new URL(response.url());
      return response.request().method() === method && url.origin === api && path.test(url.pathname);
    }, { timeout: 60000 });

    await openMxService(page, 'Samsung Care\\+');
    const dialog = page.getByRole('dialog').filter({ hasText: /Samsung Care\+/i });
    await expect(dialog).toBeVisible();
    const plan = dialog.getByRole('radio', { checked: true }).filter({ visible: true });
    await expect(plan).toHaveCount(1);
    const terms = dialog.getByRole('checkbox').filter({ visible: true });
    await expect(terms.first()).toBeVisible();
    for (const box of await terms.all()) {
      if (!await box.isChecked()) await box.locator('..').click();
      await expect(box).toBeChecked();
    }
    const add = dialog.getByRole('button', { name: /Agregar al carrito/i });
    await expect(add).toBeEnabled();
    const planSku = await add.getAttribute('data-modelcode');
    expect(planSku).toMatch(/^[A-Z0-9-]+$/i);
    const quoted = Number(await add.getAttribute('data-modelprice'));
    expect(quoted).toBeGreaterThan(0);
    await expect(dialog.getByText(planSku, { exact: true })).toBeVisible();
    const [ack] = await Promise.all([
      observe('POST', /^\/tokocommercewebservices\/v2\/mx\/users\/current\/carts\/[^/]+\/entries\/\d+\/services$/),
      add.click(),
    ]);
    expect(ack.ok(), 'The service must be accepted by the native cart').toBe(true);
    await expect(dialog).toBeHidden();
    const [response] = await Promise.all([
      observe('GET', /^\/tokocommercewebservices\/v2\/mx\/users\/current\/carts\/current$/),
      page.reload({ waitUntil: 'domcontentloaded' }),
    ]);
    expect(response.ok()).toBe(true);
    const model = await response.json();
    expect(model.entries).toHaveLength(2);
    const service = model.entries.find(row => row.isServiceEntry);
    const phone = model.entries.find(row => !row.isServiceEntry);
    expect(phone).toMatchObject({ product: { code: sku }, quantity: 1,
      selectedAddedServices: [{ serviceProduct: { code: planSku }, quantity: 1 }] });
    expect(service).toMatchObject({ product: { code: planSku }, quantity: 1,
      totalPrice: { currencyIso: 'MXN' }, totalBasePrice: { currencyIso: 'MXN' } });
    // MX can discount the whole premium. Require a real priced plan and
    // reconcile its discount with both the net amount and cart total.
    expect(service.totalBasePrice.value).toBeCloseTo(quoted, 2);
    expect(service.discountValue).toBeGreaterThanOrEqual(0);
    expect(service.totalPrice.value).toBeGreaterThanOrEqual(0);
    expect(service.totalPrice.value).toBeCloseTo(service.totalBasePrice.value - service.discountValue, 2);
    expect(model.totalPrice.currencyIso).toBe('MXN');
    expect(model.totalPrice.value).toBeCloseTo(phone.totalPrice.value + service.totalPrice.value, 2);
    const proof = { sku, planSku, price: service.totalBasePrice.value, discount: service.discountValue,
      servicePrice: service.totalPrice.value, total: model.totalPrice.value };
    await expect(main.getByText(sku, { exact: true })).toBeVisible();
    await expect(main.getByText(/Samsung Care\+/i).filter({ visible: true }).first()).toBeVisible();
    const remove = main.getByRole('button', { name: /^(?:Eliminar|Remove) (?:Servicios (?:Adicionales|Especiales)|Samsung Care\+)$/i });
    await expect(remove).toHaveCount(1);
    await expect(remove).toBeVisible();
    await expect(remove).toBeEnabled();
    await remove.scrollIntoViewIfNeeded();
    await info.attach('cart-care', { contentType: 'application/json', body: JSON.stringify(proof) });
    await info.attach('cart-care-delete', { contentType: 'image/png', body: await page.screenshot() });
  });
});
