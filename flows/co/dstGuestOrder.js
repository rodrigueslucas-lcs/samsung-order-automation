import { expect } from '@playwright/test';
import { prepareReceiptInbox } from '../smb/dstOrderEmail';
import coConfig from '../../config/markets/co';
import { reachCoGuestPayment } from '../smb/dstCoGuest';
import { watchCoGuestPickup } from './dstGuestPickup';
import { verifyDstGuestIdentity } from '../smb/dstGuestRewards';
import safety from '../smb/dstPilotSafety';
import reminder from './notificationReminder.cjs';
import MarketPaymentPage from '../../pages/MarketPaymentPage';
import debit from '../../utils/coDebit.cjs';
import sandbox from '../../utils/coTestCard';
import guards from '../../utils/destructiveGuards';
import submission from '../../utils/qstSubmissionHold.cjs';
import evidence from '../../reporting/evidence/evidenceContext';

// UPP exposes one combined card panel. Cuotas mensuales remains visible
// for debit. Require the provider's own classification for this placement.
class CoDebitPayment extends MarketPaymentPage {
  async fillCardData(card) {
    this.quote = this.page.waitForResponse(async response => {
      const url = new URL(response.url());
      if (url.origin !== 'https://api.mercadopago.com' ||
          !url.pathname.endsWith('/payment_methods/installments') ||
          response.request().method() !== 'GET' || response.status() !== 200) return false;
      return debit.debitQuote(url.href, await response.json());
    }, { timeout: 60000 }).then(() => true, () => false);
    await super.fillCardData(card);
  }

  async selectInstallments() {
    if (!await this.quote) throw Error('CO_PAYMENT_NOT_PROVEN_DEBIT');
    const cuotas = this.page.getByRole('combobox', { name: /Cuotas mensuales/i });
    await expect(cuotas).toBeVisible();
    if (await cuotas.isEnabled()) await super.selectInstallments();
  }
}

export async function placeCoDstGuestOrder(browser, info, id, verify) {
  if (!['SAM-24921','SAM-24916','SAM-24917','SAM-24907','SAM-24908','SAM-24918','SAM-24913'].includes(id) || !info.title.startsWith(id + ' ')) throw Error('CO_DST_ORDER_OUT_OF_SCOPE');
  if (id === 'SAM-24921' && typeof verify !== 'function') throw Error('CO_ORDER_PROCESS_BO_REQUIRED');
  const config = coConfig.getCoQstConfig();
  if (process.env.DST_DIRECT_ORDER_ID !== id || process.env.DST_ENVIRONMENT !== 'S2' ||
      config.environment !== 'S2' || config.baseUrl.href !== 'https://stg2.shop.samsung.com/co/' ||
      config.setupUrl.href !== 'https://stg2.shop.samsung.com/getcookie.html' ||
      config.pdpUrl.origin !== config.baseUrl.origin || config.pdpUrl.pathname !== '/co/p/' + config.sku ||
      info.retry || info.repeatEachIndex) {
    throw Error('BLOCKED: ' + id + ' requires a single explicit CO S2 run with both submit flags enabled.');
  }
  guards.requirePaymentSubmitOptIn();
  guards.requireOptIn('ALLOW_ORDER_SUBMIT', 'Order submit');
  const hold = submission.submissionHold('CO', 'S2', id);
  hold.assertClear();
  const isDebit = id === 'SAM-24913';
  const card = isDebit ? debit.loadDebitFixture() : sandbox.getCoTestCard();
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] }, serviceWorkers: 'block' });
  let pickup;
  try {
    const page = await context.newPage();
    const capture = page.screenshot.bind(page);
    page.screenshot = options => capture({
      ...safety.pilotScreenshotOptions(options, info),
      mask: [page.locator('input, iframe, .address-details, .address__formatted-address, [data-activestepname="CHECKOUT_STEP_PAYMENT"]')],
    });
    let preparedPath;
    let armed = false;
    let submitted;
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
          submitted = Date.now();
          return route.continue();
        }
      }
      return route.abort('blockedbyclient');
    });
    await reminder.installCoNotificationReminder(page);
    await verifyDstGuestIdentity(page, config, 'CO');
    const box = id === 'SAM-24917' ? await prepareReceiptInbox(page, 'CO') : null;
    if (id === 'SAM-24908') pickup = watchCoGuestPickup(page, config, info);
    await reachCoGuestPayment(page, config, async stage => {
      if (stage === 'cart') await expect(page.getByRole('textbox', { name: 'Quantity', exact: true })).toHaveValue('1');
    }, { validateHome: id === 'SAM-24907', receiptEmail:box?.email, pickup });
    await expect(page).toHaveURL(/^https:\/\/stg2\.shop\.samsung\.com\/co\/checkout\/one\?step=CHECKOUT_STEP_PAYMENT/);
    const Payment = isDebit ? CoDebitPayment : MarketPaymentPage;
    const payment = new Payment(page, { market: 'CO' });
    if (box || isDebit || pickup || id === 'SAM-24921' || id === 'SAM-24907' || id === 'SAM-24918') {
      // Hosted UPP fields can arrive after the generic 30s payment-mode
      // race. Expand once and wait for the guest field, never reselect it.
      const panel = payment.creditCardOption;
      await expect(panel).toBeVisible({ timeout: 90000 });
      if (await panel.getAttribute('aria-expanded') !== 'true') await panel.click();
      await expect(panel).toHaveAttribute('aria-expanded', 'true');
      await expect(page.frameLocator('iframe[name="cardNumber"]').locator('#cardNumber')).toBeEditable({ timeout: 60000 });
      await expect(panel).toHaveAttribute('aria-expanded', 'true');
    }
    await payment.selectCreditCard();
    await payment.fillCardData(card);
    await payment.validateCreditCardReady(card);
    if (isDebit) {
      await info.attach('CO provider card classification', {
        body: JSON.stringify({ paymentType: 'debit_card', installmentsControl: true }), contentType: 'application/json',
      });
    }
    if (!preparedPath || sent) throw Error('CO UPP preparation could not be verified. Do not submit.');
    if (pickup) await pickup.assertReady();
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
      zephyrId: id, orderCode: publicCode, createdInThisExecution: true, ...(isDebit ? { paymentType: 'debit_card' } : {}),
      ...(pickup ? { storePickup: true, collapsedPickupValidated: true } : {}) });
    if (id === 'SAM-24918') {
      const name = /^(?:Revisar|Ver|Consultar) (?:mis |mi |el |los )?(?:pedidos?|[oó]rdenes|orden)$|^Review (?:the )?orders?$/i;
      const main = page.getByRole('main');
      const review = main.getByRole('button', { name }).or(main.getByRole('link', { name })).filter({ visible: true });
      try {
        await expect(review).toBeVisible({ timeout: 30000 });
        await expect(visibleCode).toBeVisible();
        await info.attach('CO review order', { body: await review.screenshot({ animations: 'disabled' }), contentType: 'image/png' });
        evidence.recordBusinessEvidence(info, { zephyrId: id, orderCode: publicCode, reviewOrderVisible: true });
      } finally {
        const controls = page.locator('main a:visible, main button:visible');
        const labels = (await controls.allTextContents()).map(text => text.trim()).filter(text =>
          /^[A-Za-zÁÉÍÓÚáéíóúÑñ ]{3,45}$/.test(text) && /orden|pedido|order|compra/i.test(text));
        await info.attach('CO receipt actions', { body: JSON.stringify(labels), contentType: 'application/json' });
      }
    }
    if (box) {
      const proof = await box.verify(publicCode, info);
      evidence.recordBusinessEvidence(info, { zephyrId:id, orderCode:publicCode, ...proof });
    }
    if (id === 'SAM-24921') await verify(created.orderCode, submitted);
    hold.confirmed(created.orderCode);
  } finally {
    pickup?.stop();
    await context.close();
  }
}
