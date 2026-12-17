const amount = /^(?:[1-9]\d{0,2}(?:\.\d{3})+|[1-9]\d*)$/;
function pesos(value) {
  if (!amount.test(value)) return null;
  const parsed = Number(value.replaceAll('.', ''));
  return Number.isSafeInteger(parsed) ? parsed : null;
}

// Chile's direct card form quotes the financed total in parentheses.
// The rounded CLP installment may differ by less than one peso per payment.
function atCashPrice(labels, displayedTotal) {
  const total = pesos(/^\s*\$\s*([\d.]+)\s*$/.exec(displayedTotal.replace(/^\u200b/, ""))?.[1]);
  if (!total) return null;
  const options = labels.flatMap((text, index) => {
    const match = /^\s*([1-9]\d?)\s+cuotas?\s+de\s+\$\s*([\d.]+)\s*\(\s*\$\s*([\d.]+)\s*\)\s*$/i.exec(text);
    if (!match) return [];
    const count = Number(match[1]);
    const monthly = pesos(match[2]);
    if (pesos(match[3]) !== total || !monthly || monthly !== Math.round(total / count)) return [];
    return [{ index, count, monthly, total }];
  });
  if (!options.some(row => row.count === 1)) return null;
  return options.find(row => row.count > 1) || null;
}

module.exports = { atCashPrice };
