import { test, expect } from '@playwright/test';
import coConfig from '../../../../../config/markets/co';
import { reachCoGuestPayment } from '../../../../../flows/smb/dstCoGuest';
import { verifyDstGuestIdentity } from '../../../../../flows/smb/dstGuestRewards';
import safety from '../../../../../flows/smb/dstPilotSafety';
import reminder from '../../../../../flows/co/notificationReminder.cjs';
import MarketPaymentPage from '../../../../../pages/MarketPaymentPage';
import sandbox from '../../../../../utils/coTestCard';
import guards from '../../../../../utils/destructiveGuards';
import submission from '../../../../../utils/qstSubmissionHold.cjs';
import evidence from '../../../../../reporting/evidence/evidenceContext';

// No stored identity, form recording, retries or automatic financial fallback.
test.use({ trace: 'off', screenshot: 'off', video: 'off' });
test.describe.configure({ retries: 0, timeout: 480000 });

test('SAM-24916 @dst @co @base-store @p2 @guest @destructive - Order confirmation screen', async ({ browser }, info) => {
  const id = 'SAM-24916';
  const config = coConfig.getCoQstConfig();
  if (process.env.DST_DIRECT_ORDER_ID !== id || process.env.DST_ENVIRONMENT !== 'S2' ||
      config.environment !== 'S2' || config.baseUrl.href !== 'https://stg2.shop.samsung.com/co/' ||
      config.setupUrl.href !== 'https://stg2.shop.samsung.com/getcookie.html' ||
      config.pdpUrl.pathname !== '/co/p/' + config.sku || info.retry || info.repeatEachIndex) {
    throw Error('BLOCKED: SAM-24916 requires a single explicit CO S2 run with both submit flags enabled.');
  }
  guards.requirePaymentSubmitOptIn();
  guards.requireOptIn('ALLOW_ORDER_SUBMIT', 'Order submit');
  const hold = submission.submissionHold('CO', 'S2', id);
  hold.assertClear();
  const card = sandbox.getCoTestCard();
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] }, serviceWorkers: 'block' });
  try {
    const page = await context.newPage();
    const capture = page.screenshot.bind(page);
    page.screenshot = options => capture({
      ...safety.pilotScreenshotOptions(options, info),
      mask: [page.locator('input, iframe, [data-activestepname="CHECKOUT_STEP_PAYMENT"]')],
    });
    let preparedPath;
    let armed = false;
    let sent = 0;
    await context.route(/\/(?:submitOrder|placeOrder|orders)(?:[/?]|$)/i, async route => {
      const request = route.request();
      if (['GET', 'HEAD', 'OPTIONS'].includes(request.method())) return route.fallback();
      const url = new URL(request.url());
      // CO #30 uses one initial UPP preparation before the card fields load,
      // then a single payment on the same cart. Never authorize a replay.
      if (request.method() === 'POST' && url.origin === 'https://s2-smb-api-cdn.ecom-stg.samsung.com' &&
          /^\/tokocommercewebservices\/v2\/co\/users\/[^/]+\/carts\/[^/]+\/paymentmodes\/co-UPPMercadoCC\/submitOrder$/.test(url.pathname)) {
        const body = request.postDataJSON();
        if (!preparedPath && !armed && body?.initialSubmit === true &&
            Object.keys(body).every(key => ['code','checksum','merchantReference','initialSubmit'].includes(key))) {
          preparedPath = url.pathname;
          return route.continue();
        }
        if (armed && !sent && preparedPath === url.pathname && body?.paymentModeCode === 'co-UPPMercadoCC' &&
            body.submitOrderEnabled === true && body.initialSubmit !== true) {
          sent++;
          return route.continue();
        }
      }
      return route.abort('blockedbyclient');
    });
    await reminder.installCoNotificationReminder(page);
    await verifyDstGuestIdentity(page, config, 'CO');
    await reachCoGuestPayment(page, config, async stage => {
      if (stage === 'cart') await expect(page.getByRole('textbox', { name: 'Quantity', exact: true })).toHaveValue('1');
    });
    await expect(page).toHaveURL(/^https:\/\/stg2\.shop\.samsung\.com\/co\/checkout\/one\?step=CHECKOUT_STEP_PAYMENT/);
    const payment = new MarketPaymentPage(page, { market: 'CO' });
    await payment.selectCreditCard();
    await payment.fillCardData(card);
    await payment.validateCreditCardReady(card);
    if (!preparedPath || sent) throw Error('CO UPP preparation could not be verified. Do not submit.');
    hold.begin();
    armed = true;
    const created = await payment.placeOrderAndCapture({
      orderResponsePathPattern: /^\/tokocommercewebservices\/v2\/co\/users\/[^/]+\/orders\/[^/]+$/i,
    });
    expect(sent).toBe(1);
    expect(created.orderCode).toMatch(/^CO\d{6}-\d{8}(?:_\d+)?$/);
    const publicCode = created.orderCode.split('_')[0];
    await expect(page).toHaveURL(url => url.origin === config.baseUrl.origin &&
      /^\/co\//.test(url.pathname) && /confirmation|confirmacion|checkout\/order|success/i.test(url.pathname), { timeout: 90000 });
    const visibleCode = page.getByText(/^N[uú]mero de pedido:$/i).locator('..').filter({
      has: page.getByText(publicCode, { exact: true }),
    }).filter({ visible: true }).first();
    await expect(visibleCode).toBeVisible({ timeout: 90000 });
    await info.attach('public-order-number', { body: await visibleCode.screenshot(), contentType: 'image/png' });
    evidence.recordBusinessEvidence(info, { suite: 'DST', market: 'CO', store: 'BASE_STORE', environment: 'S2',
      zephyrId: id, orderCode: publicCode, createdInThisExecution: true });
    hold.confirmed(created.orderCode);
  } finally {
    await context.close();
  }
});
