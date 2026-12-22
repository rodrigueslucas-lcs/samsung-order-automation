const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { chromium, expect } = require('@playwright/test');

function loadPage(file, globals) {
  const source = fs.readFileSync(`pages/${file}.js`, 'utf8')
    .replace(/^import .*;\r?\n/gm, '').replace('export default class', 'class');
  return vm.runInNewContext(source + '\n' + file, { ...globals, destructiveGuards: {} });
}

const PaymentPage = loadPage('PaymentPage', {
  expect, BasePage: class { constructor(page) { this.page = page; } async screenshot() {} },
});
const MarketPaymentPage = loadPage('MarketPaymentPage', {
  PaymentPage, paymentMarketProfile: { getPaymentMarketProfile: code => ({ code }) },
});
const checkout = 'https://stg2.shop.samsung.com/pe/checkout/one?step=CHECKOUT_STEP_PAYMENT';
const wallet = '<button onclick="window.usedWallet=true"><h2>Billeteras digitales</h2></button>';
function panel(upp, mode) {
  return `<div role="button" aria-expanded="false" onclick="this.setAttribute('aria-expanded','true')">
    <h2>Tarjeta de Crédito / Débito${upp ? ' through UPP' : ''}</h2>
    <img class="payment-image ${mode}">
  </div>`;
}

test('PE Rewards uses the hosted card form between two other forms with identical controls', async () => {
  const browser = await chromium.launch({ headless: true, channel: 'chrome' });
  try {
    const page = await browser.newPage();
    const holder = '<input id="input-checkout__cardholderName">';
    const fields = '<div>' + holder + '</div><select aria-label="Cuántas cuotas"><option value="1">1</option></select>';
    const stale = '<section>' + fields + '</section>';
    const active = '<section id="active"><div><iframe name="cardNumber" srcdoc="<input id=cardNumber>"></iframe></div>' + fields + '</section>';
    await page.route('**/*', route => route.fulfill({ contentType: 'text/html; charset=utf-8',
      body: panel(true, 'pe-UPPMercadoCC') + stale + active + stale }));
    await page.goto(checkout);
    const payment = new MarketPaymentPage(page, { market: 'PE', requirePeNativeCard: true });
    await payment.selectCreditCard();
    await payment.cardHolderInput.fill('QA');
    assert.deepEqual(await page.locator('section input').evaluateAll(items => items.map(i => i.value)), ['', 'QA', '']);
    assert.equal(await payment.installmentsCombobox.evaluate(el => el.closest('section').id), 'active');
    await page.locator('#active').evaluate((el, html) => el.insertAdjacentHTML('beforeend', html), holder);
    await assert.rejects(payment.cardHolderInput.fill('other'), /strict mode violation/);
  } finally { await browser.close(); }
});

test('PE registered checkout waits through the card re-render and never enters wallets', async () => {
  const browser = await chromium.launch({ headless: true, channel: 'chrome' });
  try {
    const page = await browser.newPage();
    await page.route('**/*', route => route.fulfill({ contentType: 'text/html', body: wallet }));
    const payment = () => new MarketPaymentPage(page, { market: 'PE', requirePeNativeCard: true });
    for (const [upp, mode] of [[true, 'pe-UPPMercadoCC'], [false, 'pe-mercadoCC']]) {
      await page.goto(checkout);
      const card = payment();
      await page.evaluate(html => setTimeout(() => document.body.insertAdjacentHTML('beforeend', html), 150),
        panel(upp, mode) + '<iframe name="cardNumber" srcdoc="<input id=cardNumber>"></iframe><input id="input-checkout__cardholderName">');
      await card.selectCreditCard();
      assert.equal(card.selectedPeCreditMode, mode);
      assert.equal(await card.creditCardOption.getAttribute('aria-expanded'), 'true');
      assert.equal(await page.evaluate(() => window.usedWallet), undefined);
    }
    for (const html of [panel(true, 'pe-mercadoCC'), panel(false, 'pe-pagoEfectivo'),
      panel(true, 'pe-UPPMercadoCC') + panel(false, 'pe-mercadoCC')]) {
      await page.setContent(wallet + html);
      const card = payment();
      await assert.rejects(card.selectCreditCard(), /PE_NATIVE_CREDIT_MODE_UNPROVEN|strict mode violation/);
      assert.equal(card.selectedPeCreditMode, undefined);
      assert.equal(await page.locator('[aria-expanded=true]').count(), 0);
    }
    for (const url of [checkout.replace('stg2.', 'stg1.'), checkout.replace('/pe/', '/co/'),
      checkout.replace('/pe/', '/pe/multistore/pe_membership_vip/')]) {
      await page.goto(url);
      await assert.rejects(payment().selectCreditCard(), /PE_NATIVE_CARD_REQUIRES_S2_BASE_CHECKOUT/);
    }
  } finally { await browser.close(); }
});
