const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function paymentWithResponses({
  submitBody,
  submitPath = '/tokocommercewebservices/v2/pe/users/current/carts/current/paymentmodes/pe-mercadoCC/submitOrder',
  includeOrder = true,
  capture,
  alerts = [],
  attachments = [],
  transient = false,
  firstSubmit,
} = {}) {
  const source = fs.readFileSync(path.join(__dirname, '../../pages/PaymentPage.js'), 'utf8')
    .replace(/^import .*;\r?\n/gm, '')
    .replace('export default class PaymentPage', 'class PaymentPage');
  const PaymentPage = vm.runInNewContext(`${source}\nPaymentPage;`, {
    BasePage: class {}, destructiveGuards: { requirePaymentSubmitOptIn() {} }, URL,
    Buffer,
    test: { info: () => ({ attach: async (_, options) => attachments.push(JSON.parse(options.body)) }) },
    peEvidence: {
      capturePaymentAlert: async page => alerts.push(page),
      paymentAlert: () => ({ isVisible: async () => false, waitFor: () => transient ? Promise.resolve() : new Promise(() => {}) }),
    },
  });
  const payment = Object.create(PaymentPage.prototype);
  const listeners = new Map();
  const pending = () => new Promise(() => {});
  const response = (pathname, body, status = 200, method = 'GET') => ({
    url: () => `https://stg.example.test${pathname}`,
    ok: () => status >= 200 && status < 300,
    status: () => status,
    request: () => ({ method: () => method }),
    json: async () => body,
    text: async () => JSON.stringify(typeof body === 'object' ? body : { code: body }),
  });
  payment.screenshot = async () => {};
  payment.page = {
    on: (name, fn) => listeners.set(name, fn),
    off: (name) => listeners.delete(name),
    url: () => 'https://stg.example.test/pe/orderConfirmation',
    waitForURL: pending, waitForFunction: pending, waitForTimeout: pending,
    locator: () => ({ innerText: async () => '' }),
    getByRole: () => ({ filter: () => ({ first: () => ({ waitFor: pending }) }) }),
  };
  payment.placeOrderButton = {
    scrollIntoViewIfNeeded: async () => {}, waitFor: async () => {}, isEnabled: async () => true,
    click: async () => {
      const record = listeners.get('response');
      if (firstSubmit) record(response(submitPath, firstSubmit, 200, 'POST'));
      if (capture) record(capture);
      if (submitBody) record(response(submitPath, submitBody, 200, 'POST'));
      if (!includeOrder) return;
      record(response('/tokocommercewebservices/v2/pe/users/current/carts/current?fields=code,orderEntries', 'PE261013-64011211'));
      record(response('/tokocommercewebservices/v2/pe/users/current/orders/failed', 'PE261013-99999999', 500));
      record(response('/tokocommercewebservices/v2/pe/users/current/orders/PE261013-64011210_123', 'PE261013-64011210_123'));
    },
  };
  return payment;
}

test('PE order capture ignores replacement carts and failed responses, preserving the confirmed order identity', async () => {
  const payment = paymentWithResponses();
  const result = await payment.placeOrderAndCapture({
    orderCodePattern: /\bPE\d{6}-\d{8}(?=_|\b)/i,
    orderResponsePathPattern: /\/users\/[^/]+\/orders(?:\/|$)/i,
  });
  assert.equal(result.orderCode, 'PE261013-64011210');
  assert.equal(result.outcome, 'ORDER_CODE_RESPONSE');
  assert.equal(result.responses.length, 3, 'filtered responses remain available as network diagnostics');
});

const peCaptureOptions = {
  orderCodePattern: /\bPE\d{6}-\d{8}(?=_|\b)/i,
  orderResponsePathPattern: /\/users\/[^/]+\/orders(?:\/|$)/i,
  submitResponsePathPattern: /\/users\/[^/]+\/carts\/[^/]+\/paymentmodes\/pe-mercadoCC\/submitOrder$/i,
};

test('PE UPP captures the amount rejection at checkout and fails without waiting for an order', async () => {
  const alerts = [];
  const capture = {
    url: () => 'https://up-stg1-api.samsungosp.com/upp-orch-api/v1/transactions/auth-captures',
    request: () => ({ method: () => 'POST' }), status: () => 500, ok: () => false,
    json: async () => ({ resultCode: 'ValidationError', developerMessage: 'Requested Amount not matches with base string given', private: 'not-for-logs' }),
  };
  const payment = paymentWithResponses({ alerts, capture, includeOrder: false });
  await assert.rejects(payment.placeOrderAndCapture({ ...peCaptureOptions, peUpp: true }), error =>
    /PE_S2_UPP_AMOUNT_MISMATCH.*checkout alert captured/.test(error.message) && !error.message.includes('not-for-logs'));
  assert.deepEqual(alerts, [payment.page]);
  for (const [peUpp, change] of [[false, {}], [true, {url: () => 'https://different.test/auth-captures'}],
    [true, {json: async () => ({ resultCode: 'ValidationError', developerMessage: 'other' })}]]) {
    const other = paymentWithResponses({ alerts, capture: { ...capture, ...change } });
    assert.equal((await other.placeOrderAndCapture({ ...peCaptureOptions, peUpp })).orderCode, 'PE261013-64011210');
  }
  assert.equal(alerts.length, 1);
});

test('PE HTTP 200 with the observed submitOrder rejection fails immediately without exposing its body', async () => {
  const payment = paymentWithResponses({
    submitBody: { type: 'submitOrderDataWsDto', code: 601, details: 'sensitive fixture must not be logged' },
    includeOrder: false,
  });
  await assert.rejects(payment.placeOrderAndCapture(peCaptureOptions), (error) => {
    assert.match(error.message, /business code 601 despite HTTP success/);
    assert.match(error.message, /Do not retry blindly/);
    assert.doesNotMatch(error.message, /sensitive fixture|TIMEOUT/);
    return true;
  });
});

test('PE rejection recognition is scoped to the submit endpoint and exact response type', async () => {
  for (const options of [
    { submitPath: '/tokocommercewebservices/v2/pe/other/payment', submitBody: { type: 'submitOrderDataWsDto', code: 601 } },
    { submitBody: { type: 'cartWsDTO', code: 601 } },
  ]) {
    const result = await paymentWithResponses(options).placeOrderAndCapture(peCaptureOptions);
    assert.equal(result.orderCode, 'PE261013-64011210');
  }
});

test('PE UPP reports a 502 only after a matching provisional submit and keeps the order unconfirmed', async () => {
  const capture = {
    url: () => 'https://up-stg1-api.samsungosp.com/upp-orch-api/v1/transactions/auth-captures',
    ok: () => false, status: () => 502, request: () => ({ method: () => 'POST' }),
    json: async () => { throw Error('private gateway response'); },
  };
  const submit = { type: 'submitOrderDataWsDto', code: 100 };
  for (const [firstSubmit, submitBody, expected] of [
    [submit, undefined, true],
    [undefined, submit, false],
    [submit, submit, false],
    [{ ...submit, code: 501 }, undefined, false],
  ]) {
    const alerts = [];
    const payment = paymentWithResponses({ firstSubmit, capture, submitBody, alerts, transient: true, includeOrder: false });
    await assert.rejects(payment.placeOrderAndCapture({ ...peCaptureOptions, peUpp: true }), error => {
      assert.match(error.message, /PAYMENT_OUTCOME_UNCONFIRMED PE_S2_UPP_ALERT: .*checkout alert captured.*Reconcile before retry/);
      assert.equal(error.message.includes('UPP auth-captures HTTP 502'), expected);
      assert.doesNotMatch(error.message, /private gateway response/);
      return true;
    });
    assert.deepEqual(alerts, [payment.page]);
  }
});

test('PE UPP captures a transient message and records both submit stages without payloads', async () => {
  const alerts = [], attachments = [];
  const submit = { type: 'submitOrderDataWsDto', code: 100, unrelated: 'private' };
  const capture = {
    url: () => 'https://up-stg1-api.samsungosp.com/upp-orch-api/v1/transactions/auth-captures',
    ok: () => true, status: () => 200, request: () => ({ method: () => 'POST' }),
    json: async () => ({ resultCode: 'Success', unrelated: 'private' }),
  };
  const payment = paymentWithResponses({ alerts, attachments, capture, firstSubmit: submit,
    transient: true, includeOrder: false, submitBody: { ...submit, code: 501 } });
  await assert.rejects(payment.placeOrderAndCapture({ ...peCaptureOptions, peUpp: true }), /PE_S2_UPP_ALERT.*checkout alert captured/);
  assert.deepEqual(alerts, [payment.page]);
  assert.deepEqual(attachments, [[
    { step: 'submitOrder', http: 200, businessCode: '100' },
    { step: 'auth-captures', http: 200, resultCode: 'Success' },
    { step: 'submitOrder', http: 200, businessCode: '501' },
  ]]);
});
