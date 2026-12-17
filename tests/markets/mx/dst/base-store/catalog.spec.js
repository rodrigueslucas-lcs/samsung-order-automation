import { test } from '@playwright/test';
import { runCatalogCase } from '../../../../../flows/smb/dstCatalog';
import { withDstGuestScenario } from '../../../../../flows/smb/dstGuestRewards';
import mxConfig from '../../../../../utils/mxConfig';

test('SAM-24970 @dst @mx @base-store @p2 @guest - PDP variant selection and add', async ({ browser }, info) => {
  test.setTimeout(360000);
  await withDstGuestScenario(browser, info, 'MX', 'SAM-24970', async (page, base) => {
    // Start on the red S25+ and explicitly select the stocked blue SKU.
    const explicit = process.env.MX_QST_SKU || process.env.MX_SMOKE_SKU || process.env.MX_SMOKE_PDP_URL;
    const config = base.environment === 'S2' && !explicit
      ? { ...mxConfig.getMxConfig({ ...process.env, MX_QST_SKU: 'SM-S936BZRMLTM' }), variantSku: 'SM-S936BDBMLTM' }
      : base;
    const entry = { id: 'SAM-24970', market: 'MX', store: 'BASE_STORE', kind: 'pdp-add' };
    await test.step(config.environment === 'S2'
      ? 'Approved direct S2 PDP entry, select another variant and verify it in Cart'
      : 'Select the native PLP product, change its variant and verify it in Cart',
    () => runCatalogCase(page, config, entry));
  });
});
