import { test, expect } from '@playwright/test';
import { withDstGuestScenario } from '../../../../../flows/smb/dstGuestRewards';
import care from '../../../../../flows/smb/cartServices.cjs';
import coConfig from '../../../../../config/markets/co';
import { addConfiguredProductToCoCart } from '../../../co/qst/base-store/coQstFlows';

test('SAM-24895 @dst @co @base-store @p2 @guest - Add Samsung Care+ from Cart and verify the delete control', async ({ browser }, info) => {
  test.setTimeout(360000);
  await withDstGuestScenario(browser, info, 'CO', 'SAM-24895', async (page, base) => {
    const defaults = base.environment === 'S2' && !process.env.CO_QST_SKU && !process.env.CO_QST_PDP_URL;
    const config = defaults ? coConfig.getCoQstConfig({ ...process.env, CO_QST_SKU: 'SM-A346MLVELTC' }) : base;
    const scPlusPlanSku = process.env.DST_CO_CARE_PLAN_SKU ||
      (config.environment === 'S2' && config.sku === 'SM-A346MLVELTC' ? 'P-GT-NCXCS0HV' : null);
    if (!scPlusPlanSku) throw Error('BLOCKED: Select a compatible CO product and DST_CO_CARE_PLAN_SKU for this environment.');
    const cart = await addConfiguredProductToCoCart(page, config);
    await cart.validateProductInCart();
    const proof = await test.step('Verify the linked plan, price, persistence, remove icon and removal', () =>
      care.runCoCareJourney(page, { ...config, scPlusPlanSku }));
    expect(proof.persisted).toBe(true);
    expect(proof.removed).toBe(true);
    await info.attach('cart-care', { contentType: 'application/json', body: JSON.stringify(proof) });
  });
});
