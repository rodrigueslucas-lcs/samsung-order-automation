import { test } from '@playwright/test';
import { runCatalogCase } from '../../../../../flows/smb/dstCatalog';
import { withDstGuestScenario } from '../../../../../flows/smb/dstGuestRewards';
import coConfig from '../../../../../config/markets/co';

test('SAM-24881 @dst @co @base-store @p2 @guest - PDP variant selection and add', async ({ browser }, info) => {
  test.setTimeout(360000);
  await withDstGuestScenario(browser, info, 'CO', 'SAM-24881', async (page, base) => {
    // Both A55 colours were in stock in the S2 CO feed, unlike the violet option.
    const config = base.environment === 'S2' && !process.env.CO_QST_SKU && !process.env.CO_QST_PDP_URL
      ? { ...coConfig.getCoQstConfig({ ...process.env, CO_QST_SKU: 'SM-A556EZKMLTC' }), variantSku: 'SM-A556ELBMLTC' }
      : base;
    const entry = { id: 'SAM-24881', market: 'CO', store: 'BASE_STORE', kind: 'pdp-add' };
    await test.step(config.environment === 'S2'
      ? 'Approved direct S2 PDP entry, select another variant and verify it in Cart'
      : 'Select the native PLP product, change its variant and verify it in Cart',
    () => runCatalogCase(page, config, entry));
  });
});
