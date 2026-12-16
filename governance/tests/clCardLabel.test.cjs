const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('pages/MarketPaymentPage.js', 'utf8')
  .replace(/^import .*;\r?\n/gm, '').replace('export default class MarketPaymentPage', 'class MarketPaymentPage');
const Page = vm.runInNewContext(source + '\nMarketPaymentPage;', {
  PaymentPage: class {
    constructor(page) { this.page = page; }
    async selectCreditCard() { return 'card'; }
    async placeOrderAndCapture(options) { return options; }
  },
  paymentMarketProfile: { getPaymentMarketProfile: code => ({code}) }, destructiveGuards: {},
});
function checkout(modeCount) {
  const card = {
    filter() { return this; }, first() { return this; }, async waitFor() {},
    async innerText() { return 'Tarjeta de Crédito / Débito through UPP'.normalize('NFD'); },
    locator(selector) {
      assert.equal(selector, 'img.payment-image.cl-UPPMercadoCC');
      return { count: async () => modeCount };
    },
  };
  return new Page({
    url: () => 'https://stg2.shop.samsung.com/cl/checkout/one?step=CHECKOUT_STEP_PAYMENT',
    getByRole(role, { name }) { if (role === 'button') card.pattern = name; return card; },
  }, {market:'CL'});
}
test('CL #23 accepts the two Unicode spellings and requires the exact UPP card mode', async () => {
  const payment = checkout(1);
  const pattern = payment.creditCardOption.pattern;
  for (const form of ['NFC','NFD']) assert.match('Tarjeta de Crédito / Débito through UPP'.normalize(form), pattern);
  for (const name of ['Tarjetas de Crédito y Débito (Webpay)','Mercado Pago (Crédito, Débito, Transferencia Electrónica y más)'])
    assert.doesNotMatch(name, pattern);
  for (const count of [0,2]) await assert.rejects(checkout(count).selectCreditCard(), /CL_UPP_CREDIT_MODE_UNPROVEN/);
  assert.equal(await payment.selectCreditCard(),'card');
  const options = await payment.placeOrderAndCapture();
  const url = '/tokocommercewebservices/v2/cl/users/current/carts/current/paymentmodes/cl-UPPMercadoCC/submitOrder';
  assert.match(url, options.submitResponsePathPattern);
  for (const mode of ['cl-mercadoCC','cl-flowWebPay','cl-mercadoCheckoutPro','mx-UPPMercadoCC'])
    assert.doesNotMatch(url.replace('cl-UPPMercadoCC',mode), options.submitResponsePathPattern);
});
