import { expect } from '@playwright/test';
import { withDstGuestScenario } from './dstGuestRewards';
import layout from './qstDesktop.cjs';
import clMobile from '../cl/dstMobileUi.cjs';
import { reachClGuestPayment } from '../cl/qstGuestDesktop';
import { reachPeGuestPayment } from '../pe/storefrontCheckout';
import { reachMxGuestPayment } from '../../tests/markets/mx/dst/base-store/mxFlows';
import { selectMxStandardDeliveryAndContinue } from '../mx/guestStandardPayment';
import { reachCoGuestPayment } from './dstCoGuest';

function reachMobileMxPayment(page, config, observeLayout) {
  // The default Flip6 now offers only a stock notification. This S25+
  // supports standard guest delivery, without overriding operator fixtures.
  const product = config.environment === 'S2' && config.sku === 'SM-F741BAKJLTM' &&
    !process.env.MX_QST_SKU && !process.env.MX_SMOKE_SKU && !process.env.MX_SMOKE_PDP_URL
    ? { ...config, sku: 'SM-S936BDBMLTM', pdpUrl: new URL('/mx/p/SM-S936BDBMLTM', config.baseUrl) }
    : config;
  return reachMxGuestPayment(page, product, 'mx-dst-' + Date.now() + '@mailinator.com', {
    observeLayout,
    selectMobileDelivery: (currentPage, checkout) => selectMxStandardDeliveryAndContinue(currentPage, checkout, {
      acceptProductConditions: product.sku === 'SM-S936BDBMLTM',
      // The S25+ and its gift load separate delivery defaults after the labels appear.
      waitForGroupDefaults: product.environment === 'S2' && product.sku === 'SM-S936BDBMLTM',
    }),
  });
}

const mobileCases = {
  'SAM-24834': ['CL', (page, cfg, observe) => reachClGuestPayment(page, clMobile.mobileUiProduct(cfg), observe)],
  'SAM-25107': ['PE', (page, cfg, observe) => reachPeGuestPayment(page, cfg, { observeDesktop: observe })],
  'SAM-25015': ['MX', reachMobileMxPayment],
  'SAM-24924': ['CO', (page, cfg, observe, info) => reachCoGuestPayment(page, cfg, observe, {
    selectHome: true, allowSameDay: true, shippingDiagnostics: info,
  })],
};

export async function runDstMobileUi(browser, info, market, id) {
  const [country, reachPayment] = mobileCases[id] || [];
  if (!country || country !== market) throw Error('DST_MOBILE_SCOPE_NOT_REVIEWED');
  await withDstGuestScenario(browser, info, market, id, async (page, config) => {
    expect(page.viewportSize()).toEqual({ width: 390, height: 844 });
    expect(await page.evaluate(() => navigator.maxTouchPoints > 0)).toBe(true);
    const journey = layout.desktopJourney(page, info, config, { mobile: true });
    await expect(page.locator('header:visible, [role="banner"]:visible').first()).toBeVisible({ timeout: 30000 });
    await journey.observe('home');
    const observe = async stage => {
      // ProductPage's configuration callback runs at DOMContentLoaded, before
      // the storefront replaces its PDP skeleton with the native controls.
      if (stage === 'pdp') {
        await expect(page.getByRole('main').getByRole('button', { name: /Agregar al (?:carro|carrito)|Add to cart|Add to basket/i })
          .filter({ visible: true }).first()).toBeVisible({ timeout: 60000 });
      }
      await journey.observe(stage);
    };
    if (id === 'SAM-24924') await reachPayment(page, config, observe, info);
    else await reachPayment(page, config, observe);
    await expect(page).toHaveURL(/CHECKOUT_STEP_PAYMENT/);
    journey.verify();
  });
}
