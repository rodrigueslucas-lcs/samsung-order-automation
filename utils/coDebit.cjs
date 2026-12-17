const fs = require('node:fs');
const path = require('node:path');

function loadDebitFixture() {
  // Do not fall back to the shared credit-card fixture or log provider data.
  let card;
  try {
    card = JSON.parse(fs.readFileSync(path.resolve('playwright/.auth/co-s2-debit.json'), 'utf8'));
  } catch {
    throw Error('BLOCKED: CO_S2_DEBIT_FIXTURE_REQUIRED');
  }
  if (!['number','holderName','expiry','cvv','document'].every(k => typeof card?.[k] === 'string' && card[k].trim())) {
    throw Error('BLOCKED: CO_S2_DEBIT_FIXTURE_INCOMPLETE');
  }
  return card;
}

function debitQuote(url, body) {
  const parsed = new URL(url);
  return parsed.origin === 'https://api.mercadopago.com' &&
    /^\/v\d+\/payment_methods\/installments$/.test(parsed.pathname) &&
    Array.isArray(body) && body.length > 0 &&
    body.every(row => row?.payment_type_id === 'debit_card');
}

module.exports = { loadDebitFixture, debitQuote };
