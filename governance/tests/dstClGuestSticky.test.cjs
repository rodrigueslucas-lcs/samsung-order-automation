const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { chromium, expect } = require('@playwright/test');
const deliveryBlocker = require('../../flows/smb/mobileDeliveryBlocker.cjs');

function load(file, name, sandbox) {
  const source = fs.readFileSync(file, 'utf8').replace(/^import .*;\r?\n/gm, '').replaceAll('export ', '');
  return vm.runInNewContext(source + '\n' + name, { ...sandbox, expect, test: { step: (_, run) => run() } });
}

test('CL guest captures cart and checkout at three positions and fails inline Delivery without advancing', async t => {
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const attachments = new Map();
  const info = {
    title: 'SAM-24835 mobile sticky checkout',
    attach: async (label, { body }) => attachments.set(label, body),
  };
  const proveSticky = load('flows/smb/qstMobileCheckout.js', 'proveSticky', { deliveryBlocker });
  const fixture = async (label, fixed) => page.setContent(
    '<div style="height:1200px"></div><button style="' + (fixed ? 'position:fixed;bottom:0' : '') +
    '">' + label + '</button><div style="height:1200px"></div>');
  const verify = load('flows/cl/dstGuestSticky.js', 'verifyClGuestSticky', {
    proveSticky,
    withDstGuestScenario: (_, __, market, id, run) => {
      assert.equal(market, 'CL');
      assert.equal(id, 'SAM-24835');
      return run(page, {});
    },
    reachClGuestDelivery: async (_, __, observe) => {
      await fixture('Continuar', true);
      await observe('cart');
    },
    fillClGuestShippingAddress: () => fixture('Continuar al pago', false),
    continueClRegisteredDeliveryToPayment: (_, options) => {
      assert.equal(options.addressReady, true);
      return options.inspectPaymentButton(page.getByRole('button'));
    },
  });
  await assert.rejects(verify(browser, info), /CL checkout .*must stay in the mobile viewport/);
  for (const stage of ['cart', 'checkout']) {
    const label = 'CL ' + stage;
    for (const fraction of ['0%', '50%', '100%']) {
      const png = attachments.get(label + ' at ' + fraction);
      assert.ok(Buffer.isBuffer(png) && png.length > 0);
    }
    const ratios = JSON.parse(attachments.get(label)).map(sample => sample.ratio);
    assert.deepEqual(ratios, stage === 'cart' ? [1, 1, 1] : [0, 1, 0]);
  }
});
