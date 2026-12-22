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
  const match = text.trim().match(/^Total\s*(?:MXN\s*)?\$\s*(\d+(?:\.\d{2})?)(?:\s*MXN)?$/i);
  const total = match && Number(match[1]);
  if (!(total > 0 && total <= 700)) throw Error('BLOCKED: MX_DEBIT_AUTO_APPROVAL_TOTAL_REQUIRED');
  return total;
}

module.exports = { loadDebitFixture, debitQuote, autoApprovedTotal };
