const reviewLabel = /^(?:(?:Revisar|Ver|Consultar) (?:mi |el |la )?(?:pedido|orden)|Review (?:the |my )?order)$/i;

function assertCart(cart, sku, code) {
  const expected = sku === undefined ? 0 : 1;
  if (!Array.isArray(cart?.entries) || cart.entries.length !== expected ||
      (cart.totalItems != null && cart.totalItems !== expected) ||
      (cart.appliedVouchers != null && cart.appliedVouchers.length !== 0) ||
      (code && cart.code !== code)) {
    throw Error('BLOCKED: CL_EPP_RECEIPT_CART_CONFLICT');
  }
  if (expected === 0) return cart.code;
  const line = cart.entries[0];
  if (!sku || !cart.code || line?.product?.code !== sku || line.quantity !== 1 ||
      line.giveAway || line.isServiceEntry || line.selectedAddedServices?.length ||
      cart.totalPrice?.currencyIso !== 'CLP' || !Number.isSafeInteger(cart.totalPrice.value) ||
      cart.totalPrice.value <= 0) {
    throw Error('BLOCKED: CL_EPP_RECEIPT_SINGLE_PRODUCT_REQUIRED');
  }
  return cart.code;
}

function confirmedOrder(result, record, runId, started) {
  if (result?.status !== 'PASS' || result.reason !== 'CONFIRMED_CAUSAL_ORDER' || result.stage !== 'CONFIRMATION' ||
      !/^CL\d{6}-\d{8}(?:_\d+)?$/.test(result.orderCode) || record?.status !== 'CONFIRMED' ||
      record.orderCode !== result.orderCode || record.market !== 'CL' || record.environment !== 'S2' ||
      record.kind !== 'card' || !runId || record.runId !== runId || !(Date.parse(record.at) >= started)) {
    throw Error('CL_EPP_RECEIPT_CURRENT_CONFIRMED_ORDER_REQUIRED');
  }
  return record.orderCode.split('_')[0];
}

module.exports = { assertCart, confirmedOrder, reviewLabel };
