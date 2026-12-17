function sourceEntry(cart, sku) {
  const [entry] = cart.entries || [];
  if (cart.entries?.length !== 1 || !sku || entry?.product?.code !== sku || entry.quantity !== 1 ||
      entry.isServiceEntry || entry.giveAway || entry.selectedAddedServices?.length) {
    throw Error('PE_TRADE_UP_SOURCE_REQUIRED');
  }
  if (!entry.availableServices?.some(service => service.serviceCategory?.code === 'tradeup')) {
    throw Error('BLOCKED: PE_TRADE_UP_NOT_OFFERED_FOR_SKU');
  }
  return entry;
}

function quotedDiscount(text) {
  const values = [...text.matchAll(/Descuento por Ecocanje\s*S\/\s*(\d{1,3}(?:,\d{3})*\.\d{2})(?!\d)/gi)];
  const discount = Number(values[0]?.[1].replace(/,/g, ''));
  if (values.length !== 1 || !Number.isFinite(discount) || discount <= 0) throw Error('PE_ECOCANJE_QUOTE_REQUIRED');
  return discount;
}

function verifyLinkedDiscount(before, after, sku, discount) {
  const original = sourceEntry(before, sku);
  const [row] = after.entries || [];
  const [selected] = row?.selectedAddedServices || [];
  const [external] = after.externalServiceEntries || [];
  const code = selected?.serviceProduct?.code;
  const pen = amount => amount?.currencyIso === 'PEN' && Number.isFinite(amount.value) && amount.value >= 0;
  const cents = value => Math.round(value * 100);
  if (after.entries?.length !== 1 || row.product?.code !== sku || row.quantity !== 1 ||
      !Number.isInteger(row.entryNumber) || row.entryNumber !== original.entryNumber ||
      row.selectedAddedServices?.length !== 1 || after.externalServiceEntries?.length !== 1 ||
      selected.serviceType !== 'TRADE_UP' || external.serviceType !== 'TRADE_UP' ||
      typeof code !== 'string' || !code.trim() || external.serviceProduct?.code !== code ||
      selected.quantity !== 1 || external.quantity !== 1 ||
      external.orderEntry?.entryNumber !== row.entryNumber || external.orderEntry?.product?.code !== sku ||
      !Number.isFinite(discount) || discount <= 0 ||
      !pen(external.discountAmount) || external.discountAmount.value !== discount ||
      !pen(before.totalPrice) || !pen(after.totalPrice) ||
      cents(before.totalPrice.value) - cents(discount) !== cents(after.totalPrice.value)) {
    throw Error('PE_ECOCANJE_LINKED_DISCOUNT_UNPROVEN');
  }
}

module.exports = {sourceEntry, quotedDiscount, verifyLinkedDiscount};
