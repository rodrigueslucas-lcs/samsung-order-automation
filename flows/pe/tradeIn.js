import { expect, test } from '@playwright/test';
import peCare from './cartCare.cjs';
import { withPeTradeCart } from './tradeCart';

export async function verifyPeTradeIn(page, cfg) {
  return withPeTradeCart(page, cfg, async ({cart, registerService}) => {
    // Zephyr 3300683 explicitly asks for the delete icon after adding SC+.
    const care = await test.step('Add SC+ and verify its linked plan and remove icon after reload', () =>
      peCare.addPeCare(page, cfg));
    registerService(care.planSku);
    await test.step('Complete Plan Canje Galaxy for the same phone once', async () => {
      await cart.openTradeInJourney();
      await cart.completeTradeInJourney(cfg.environment === 'S1'
        ? {modelName:'GALAXY S24 ULTRA 5G', capacity:'Otros', valuation:'S/ 2,200.00'}
        : {});
    });
    await test.step('Verify the applied device and valuation, cart discount and SC+ removal control', async () => {
      await cart.validateTradeInAdded();
      await cart.validateTradeInSummaryAmount();
      const remove = page.getByRole('main').getByRole('button', { name:'Remove Servicios Adicionales', exact:true });
      await expect(remove).toBeEnabled();
      await expect(remove.locator('mat-icon[svgicon="icon-regular-action-remove"]')).toBeVisible();
    });
    return {care, tradeIn:cart.tradeInFixture, applied:true, summaryValidated:true};
  });
}
