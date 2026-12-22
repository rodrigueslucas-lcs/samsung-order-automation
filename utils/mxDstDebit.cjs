const fs = require('node:fs');
const path = require('node:path');

function loadDebitFixture() {
  let card;
  try {
    card = JSON.parse(fs.readFileSync(path.resolve('playwright/.auth/mx-s2-debit.json'), 'utf8'));
  } catch {
    throw Error('BLOCKED: MX_S2_DEBIT_FIXTURE_REQUIRED');
  }
  if (!/^\d{16}$/.test(card?.number) || !/^\d{3}$/.test(card?.cvv) ||
      !/^(?:0[1-9]|1[0-2])\/\d{2}$/.test(card?.expiry) || !card?.holderName?.trim()) {
    throw Error('BLOCKED: MX_S2_DEBIT_FIXTURE_INCOMPLETE');
  }
  return card;
}

function debitQuote(url, body, number) {
  const parsed = new URL(url);
  const bin = parsed.searchParams.get('bin');
  return parsed.origin === 'https://api.mercadopago.com' &&
    /^\/v\d+\/payment_methods\/installments$/.test(parsed.pathname) &&
    /^(?:\d{6}|\d{8})$/.test(bin) && number.startsWith(bin) &&
    Array.isArray(body) && body.length > 0 &&
    body.every(row => row?.payment_type_id === 'debit_card');
}

function autoApprovedTotal(text) {
  const match = text.trim().match(/^Total con IVA[\s\u200b]*(?:MXN\s*)?\$\s*(\d+(?:\.\d{2})?)(?:\s*MXN)?$/i);
  if (!match) throw Error('MX_DEBIT_TOTAL_FORMAT_UNRECOGNIZED');
  const total = Number(match[1]);
  if (!(total > 0 && total <= 700)) throw Error('BLOCKED: MX_DEBIT_AUTO_APPROVAL_TOTAL_REQUIRED');
  return total;
}

async function openDebitForm(payment, info) {
  const warning = payment.page.getByText(/Por favor,\s*verifique que los datos ingresados en su m[eé]todo de pago son correctos/i)
    .filter({ visible: true }).first();
  if (await warning.isVisible()) throw Error('MX_PAYMENT_WARNING_BEFORE_DEBIT_SELECTION');
  // Capture the provider warning or the native panel before typing anything.
  const capture = async (name, locator) => {
    await info.attach(name, {
      body: await locator.screenshot({ animations: 'disabled', timeout: 5000 }), contentType: 'image/png',
    });
  };
  const ready = await Promise.race([
    payment.selectCreditCard().then(() => true),
    warning.waitFor({ state: 'visible', timeout: 60000 }).then(() => false),
  ]).catch(async error => {
    if (error.name !== 'TimeoutError') throw error;
    if (await warning.isVisible()) return false;
    // A missing iframe with no alert is still an automation failure. Never
    // infer provider rejection or mark this timeout as a known defect.
    await capture('MX debit form timeout before card input', payment.page).catch(() => {});
    throw error;
  });
  if (!ready) {
    await capture('MX debit panel error before card input', warning);
    throw Error('MX_DEBIT_PANEL_REJECTED_BEFORE_CARD_ENTRY');
  }
}

module.exports = { openDebitForm, loadDebitFixture, debitQuote, autoApprovedTotal };
