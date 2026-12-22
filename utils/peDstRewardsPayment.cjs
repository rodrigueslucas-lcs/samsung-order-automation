const id = 'SAM-25098';
const root = 'https://stg2.shop.samsung.com/pe/';
const points = 10;

function assertScope(config, info, env = process.env) {
  if (!info.title.startsWith(id + ' ') || info.retry || info.repeatEachIndex ||
      env.TEST_MARKET !== 'PE' || env.TEST_STORE !== 'BASE_STORE' || env.TEST_SUITE !== 'DST' ||
      env.DST_ENVIRONMENT !== 'S2' || env.DST_DIRECT_ORDER_ID !== id || env.DST_PRIORITY !== 'P2' ||
      env.ALLOW_PROFILE_WRITE === '1' || env.ALLOW_PAYMENT_SUBMIT !== '1' ||
      env.ALLOW_ORDER_SUBMIT !== '1' || env.ALLOW_REWARDS_REDEEM !== '1' ||
      config.environment !== 'S2' || config.baseUrl.href !== root || config.cartUrl.href !== root + 'cart' ||
      config.setupUrl.href !== 'https://stg2.shop.samsung.com/getcookie.html' ||
      !/^[A-Z0-9-]+$/.test(config.sku || '') || config.pdpUrl.href !== root + 'p/' + config.sku) {
    throw Error('BLOCKED: PE_REWARDS_DIRECT_S2_EXPLICIT_OPT_INS_REQUIRED');
  }
}

function cents(value) {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(String(value));
  const amount = match && Number(match[1] + (match[2] || '').padEnd(2, '0'));
  if (!Number.isSafeInteger(amount) || amount <= 0) throw Error('PE_REWARDS_INVALID_PEN_AMOUNT');
  return amount;
}

function requireEmpty(cart) {
  if (cart?.type !== 'cartWsDTO' || !Array.isArray(cart.entries) || cart.entries.length || cart.paymentInfo ||
      cart.appliedVouchers?.length || cart.burnedRewardPoints || cart.externalServiceEntries?.length) {
    throw Error('BLOCKED: PE_REWARDS_EXISTING_CART_PRESERVED');
  }
}

function cartTotal(cart, sku, code) {
  const item = cart?.entries?.[0];
  if (!cart?.code || (code && code !== cart.code) || cart.entries?.length !== 1 ||
      !sku || item?.product?.code !== sku || item.quantity !== 1 || item.giveAway || item.isServiceEntry ||
      cart.totalPrice?.currencyIso !== 'PEN') throw Error('PE_REWARDS_SINGLE_CART_REQUIRED');
  return cents(cart.totalPrice.value);
}

function verifyExistingCart(cart, sku, addedAt, split, code) {
  cartTotal(cart, sku, code);
  const item = cart.entries[0];
  if (cart.type !== 'cartWsDTO' || !/^\d{13}$/.test(addedAt) || Date.parse(item.addToCartTime) !== Number(addedAt) ||
      !split || split.redeemPoints != null || split.splitRemainingAmountInt != null ||
      cart.burnedRewardPoints || cart.paymentInfo || cart.orderCode || cart.appliedVouchers?.length ||
      cart.externalServiceEntries?.length || item.selectedAddedServices?.length || cart.hasTradeIn) {
    throw Error('PE_REWARDS_SELECTED_CART_CHANGED_OR_ALREADY_PAID');
  }
  return cart.code;
}

function beforeRedemption(cart, sku, mode, split) {
  const gross = cartTotal(cart, sku);
  if (!split || split.splitRemainingAmountInt != null || split.redeemPoints != null || cart.paymentInfo ||
      cart.burnedRewardPoints || gross <= 100 * points) throw Error('PE_REWARDS_UNSPLIT_CART_REQUIRED');
  if (mode?.code !== 'pe-rewardsPaymentMode' || !Array.isArray(mode.params)) throw Error('PE_REWARDS_NATIVE_MODE_REQUIRED');
  const param = key => {
    const rows = mode.params.filter(row => row.key === key);
    return rows.length === 1 ? Number(rows[0].value?.value) : NaN;
  };
  const balance = param('redeemPoints');
  if (param('minRewardAmount') !== points || param('exchangeRate') !== 1 ||
      !Number.isSafeInteger(balance) || balance <= points) throw Error('PE_REWARDS_MINIMUM_NOT_PROVEN');
  return { sku, code: cart.code, gross, balance, remaining: gross - 100 * points };
}

function verifySplit(before, cart, split) {
  const current = cartTotal(cart, before.sku, before.code);
  if (![before.gross, before.remaining].includes(current) ||
      Number(split?.redeemPoints) !== before.balance - points ||
      cents(split?.splitRemainingAmountInt) !== before.remaining) throw Error('PE_REWARDS_SPLIT_MISMATCH');
  return before.remaining / 100;
}

function verifyDebit(order, before) {
  if (Number(order?.burnedRewardPoints) !== points || order.totalPrice?.currencyIso !== 'PEN' ||
      cents(order.totalPrice.value) !== before.remaining) throw Error('PE_REWARDS_ORDER_DEBIT_MISMATCH');
  return order;
}

module.exports = { id, points, assertScope, requireEmpty, cartTotal, verifyExistingCart, beforeRedemption, verifySplit, verifyDebit };
