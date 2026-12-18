const reviewLabel = /^Revisar pedidos$/i;

function requireEmptyCart(cart) {
  if (!Array.isArray(cart?.entries) || cart.entries.length ||
      (cart.totalItems != null && cart.totalItems !== 0) || cart.appliedVouchers?.length) {
    throw Error('BLOCKED: PE_EPP_EXISTING_CART_PRESERVED');
  }
  return cart.code;
}

function requirePurchase(cart, sku, originalCode) {
  const item = cart?.entries?.[0];
  if (!cart?.code || (originalCode && cart.code !== originalCode) ||
      !Array.isArray(cart.entries) || cart.entries.length !== 1 || !sku ||
      item?.product?.code !== sku || item.quantity !== 1 || item.giveAway ||
      item.isServiceEntry || item.selectedAddedServices?.length ||
      (cart.totalItems != null && cart.totalItems !== 1) || cart.appliedVouchers?.length ||
      cart.totalPrice?.currencyIso !== 'PEN' ||
      !Number.isFinite(cart.totalPrice.value) || cart.totalPrice.value <= 0) {
    throw Error('BLOCKED: PE_EPP_SINGLE_PURCHASE_REQUIRED');
  }
  return cart.code;
}

function confirmedOrder(result, record, runId, started) {
  if (!runId || record?.runId !== runId || record.market !== 'PE' ||
      record.environment !== 'S2' || record.kind !== 'card' || record.status !== 'CONFIRMED' ||
      !(Date.parse(record.at) >= started) || !/^PE\d{6}-\d{8}(?:_\d+)?$/.test(record.orderCode) ||
      result?.status !== 'PASS' || result.stage !== 'CONFIRMATION' ||
      result.reason !== 'CONFIRMED_CAUSAL_ORDER' || result.orderCode !== record.orderCode) {
    throw Error('PE_EPP_CURRENT_CONFIRMED_ORDER_REQUIRED');
  }
  return record.orderCode.split('_')[0];
}

module.exports = { reviewLabel, requireEmptyCart, requirePurchase, confirmedOrder };
