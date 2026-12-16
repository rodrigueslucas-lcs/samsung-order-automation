import { test, expect } from '@playwright/test';
import MarketPaymentPage from '../../pages/MarketPaymentPage';
import OrderConfirmationPage from '../../pages/OrderConfirmationPage';
import { reachPeRegisteredPayment } from './storefrontCheckout';
import { testData } from '../../utils/testData';
import attempt from '../../utils/peCardOrderAttempt.cjs';
import causal from '../../utils/causalOrderReadback.cjs';

export async function completePeRegisteredCardOrder(page, config) {
  // Check before reachPeRegisteredPayment resets this account's cart.
  attempt.assertAvailable(config);
  const api = `https://${config.environment.toLowerCase()}-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/pe`;
  let nativeCart;
  const observe = response => {
    const url = new URL(response.url());
    if (response.request().method() === 'GET' && response.ok() &&
        url.origin + url.pathname === api + '/users/current/carts/current') nativeCart = response;
  };
  page.on('response', observe);
  try {
    await reachPeRegisteredPayment(page, config, { expectedPaymentMode: /Tarjeta de Crédito \/ Débito/i });
    const payment = new MarketPaymentPage(page, { market: 'PE' });
    await test.step('Select credit/debit card and validate the existing approved PE fixture', async () => {
      await payment.selectCreditCard();
      await payment.fillCardData(testData.card);
      await payment.validateCreditCardReady(testData.card);
    });
    await expect.poll(() => Boolean(nativeCart), { timeout: 30000 }).toBe(true);
    const authorization = await nativeCart.request().headerValue('authorization');
    const read = async suffix => {
      const response = await page.context().request.get(api + suffix, {
        headers: authorization ? { authorization } : {}, maxRedirects: 0, timeout: 30000,
      }).catch(() => { throw Error('PE_CARD_CAUSAL_READ_UNAVAILABLE_NO_RETRY'); });
      if (!response.ok()) throw Error('PE_CARD_CAUSAL_READ_REJECTED_NO_RETRY');
      return response.json();
    };
    const cart = await read('/users/current/carts/current?fields=FULL');
    if (cart.entries?.length !== 1 || cart.entries[0].product?.code !== config.sku || cart.entries[0].quantity !== 1 || !(cart.totalPrice?.value > 0)) {
      throw Error('PE_CARD_CONTROLLED_CART_REQUIRED_BEFORE_SUBMIT');
    }
    const reader = causal.createCausalOrderReadback({ market: 'PE', site: 'pe' }, {
      read, sku: config.sku, quantity: 1, expectedTotal: cart.totalPrice.value,
    });
    const baseline = await reader.beforeSubmit();
    const journal = attempt.begin(page, config);
    let result;
    try {
      result = await test.step('Submit the authorized card payment exactly once', () => payment.placeOrderAndCapture({
        submitResponsePathPattern: /^\/tokocommercewebservices\/v2\/pe\/users\/[^/]+\/carts\/[^/]+\/paymentmodes\/pe-mercadoCC\/submitOrder$/i,
        orderResponsePathPattern: /^\/tokocommercewebservices\/v2\/pe\/users\/[^/]+\/orders(?:\/|$)/i,
      }));
    } catch (error) {
      const created = await reader.afterSubmit(baseline).catch(() => null);
      if (created) journal.observe(created.orderCode);
      throw error; // Retain the ambiguity marker; never submit another payment.
    }
    const created = await test.step('Prove a new order with this execution SKU, quantity and total', () => reader.afterSubmit(baseline));
    if (!created || created.orderCode.split('_')[0] !== result.orderCode.split('_')[0]) throw Error('PE_CARD_NEW_ORDER_NOT_PROVEN_NO_RETRY');
    journal.observe(created.orderCode);
    const visibleOrder = await test.step('Validate the successful confirmation and captured order number', async () => {
      const actual = await new OrderConfirmationPage(page).validateOrderCreated();
      expect(actual).toContain(created.orderCode.split('_')[0].replace(/^PE/, ''));
      return actual;
    });
    journal.confirm(created.orderCode);
    return { orderCode: created.orderCode, visibleOrder, confirmationPath: new URL(page.url()).pathname,
      paymentMode: 'pe-mercadoCC', outcome: result.outcome,
      confirmationValidated: true, causalOrderReadback: true, sku: config.sku, quantity: 1, total: cart.totalPrice.value };
  } finally { page.off('response', observe); }
}
