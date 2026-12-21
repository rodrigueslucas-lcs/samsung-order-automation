import { expect, test } from '@playwright/test';
import vip from '../../utils/peDstEppCart.cjs';

export async function verifyPeEppTradeIn(page, config, info, cart, before, openCart) {
  vip.assertScope(config, info, 'SAM-25119');
  vip.requireTradeInOffer(before, config.sku);
  await expect(page).toHaveURL(config.cartUrl.href);
  const main = page.getByRole('main');
  const { remove, icon } = vip.tradeInRemoval(main);
  await test.step('Add Plan Canje Galaxy to the original VIP cart line', async () => {
    await expect(remove).toHaveCount(0);
    await cart.openTradeInJourney();
    // The native flow can wait several minutes for the device assessment.
    // Observe only the final service POST, not the assessment or its payload.
    const writes = [];
    const observe = response => {
      const url = new URL(response.url());
      if (response.request().method() === 'POST' &&
          vip.matchesCartAction(url.origin + url.pathname, before, 'service')) writes.push(response);
    };
    page.on('response', observe);
    try {
      await cart.completeTradeInJourney();
      await cart.validateTradeInAdded();
      await cart.validateTradeInSummaryAmount();
      await expect(remove).toBeVisible({ timeout: 30000 });
      if (writes.length !== 1 || !writes[0].ok() || await writes[0].finished()) {
        throw Error('PE_EPP_TRADE_IN_SERVICE_WRITE_UNPROVEN');
      }
    } finally {
      page.off('response', observe);
    }
  });
  return test.step('Verify the reloaded phone, valuation, linked Trade-in and its delete icon', async () => {
    const proof = vip.proveTradeIn(before, await openCart(), config.sku);
    const { deviceLabel, valuation } = cart.tradeInFixture;
    await expect(main.getByText(config.sku, { exact: true })).toBeVisible({ timeout: 30000 });
    const block = main.getByRole('heading', { name: /Plan Canje Galaxy/i }).locator('..');
    await expect(block.getByText(deviceLabel, { exact: true })).toBeVisible();
    await expect(block.getByText('-' + valuation, { exact: true })).toBeVisible();
    await cart.validateTradeInSummaryAmount();
    await expect(remove).toHaveCount(1);
    await expect(remove).toBeVisible();
    await expect(remove).toBeEnabled();
    await expect(icon).toHaveCount(1);
    await info.attach('PE VIP Plan Canje removal icon after reload', {
      body: await remove.screenshot({ animations: 'disabled' }), contentType: 'image/png',
    });
    return { ...proof, deviceLabel, valuation, serviceDeleteIcon: true };
  });
}
