import { expect, test } from '@playwright/test';
import business from '../../utils/eppBusinessAssertions.cjs';
import layout from './qstDesktop.cjs';
import desktop from '../../utils/dstEppDesktop.cjs';

export async function measure(page, config, info, rows, stage) {
  await test.step('Check ' + config.market + ' EPP desktop ' + stage, async () => {
    business.assertStoreRoute(page.url(), config);
    await expect(page.getByRole('main').first()).toBeVisible({ timeout: 30000 });
    await page.evaluate(async () => {
      await document.fonts.ready;
      const initial = scrollY;
      // Re-read height during the sweep as CMS blocks hydrate below the fold.
      for (let y = 0, i = 0; y < document.documentElement.scrollHeight; y += Math.floor(innerHeight * .8)) {
        if (++i > 150) throw Error('EPP_DESKTOP_PAGE_HEIGHT_UNSTABLE');
        window.scrollTo({ top: y, behavior: 'instant' });
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      }
      window.scrollTo({ top: initial, behavior: 'instant' });
    });
    const expected = { images: ['home', 'plp', 'pdp', 'cart'].includes(stage), copyright: true };
    const ready = await page.waitForFunction(layout.inspectLayout, expected, { timeout: 20000, polling: 500 })
      .then(async handle => { await handle.dispose(); return true; }, error => {
        if (error.name !== 'TimeoutError') throw error;
        return false;
      });
    const data = await page.evaluate(layout.inspectLayout);
    const issues = desktop.findings(stage, data);
    rows.push({ stage, issues });
    await info.attach(config.market + ' EPP desktop ' + stage, {
      contentType: 'application/json', body: JSON.stringify({ stage, ready, ...data, issues }),
    });
    const mask = [
      page.locator('input,textarea,iframe,[contenteditable=true],[data-sensitive],.profile-menu,.address-box,.address-details'),
      page.locator('.checkout-contact-info-header__details,.details__name,.details__billing-address,.details__address'),
      page.locator('.address__formatted-address,.shipping-address__list,.mat-mdc-select-value,app-address-list-v2,app-payment-mode-rewards-banner'),
      page.getByText(/[^\s@]+@[^\s@]+\.[^\s@]+/),
    ];
    await info.attach(config.market + ' EPP desktop ' + stage + ' screen', {
      contentType: 'image/png', body: await page.screenshot({ fullPage: true, mask, animations: 'disabled' }),
    });
  });
}
