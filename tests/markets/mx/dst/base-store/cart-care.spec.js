import { test, expect } from '@playwright/test';
import { withDstGuestScenario } from '../../../../../flows/smb/dstGuestRewards';
import { openMxQstPdp } from '../../../mx/qst/base-store/mxQstFlows';
import { verifyMxCartCare } from '../../../../../flows/mx/dstCartCare';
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
    await verifyMxCartCare(page, config, info);
  });
});
