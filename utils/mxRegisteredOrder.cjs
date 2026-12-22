const { autoApprovedTotal } = require('./mxDstDebit.cjs');
const { submissionHold } = require('./qstSubmissionHold.cjs');
const { runId } = require('./localSamOrder.cjs');

const id = 'SAM-25002';
const sku = 'SM-F956BDBMLTM';

function directRun(config, info, env = process.env) {
  if (!env.LOCAL_SAM_ORDER_RUN || config.environment !== 'S2') return null;
  if (!runId('MX', 'S2', id, env) || env.TEST_SUITE !== 'P1/QST' || info.retry || info.repeatEachIndex ||
      !info.title.startsWith(id + ' ') || (env.MX_AUTH_SLOT || 'primary') !== 'primary' ||
      config.cartUrl.href !== 'https://stg2.shop.samsung.com/mx/cart' ||
      config.pdpUrl.href !== 'https://stg2.shop.samsung.com/mx/p/' + config.sku) {
    throw Error('MX_REGISTERED_DIRECT_SCOPE');
  }
  // An ambiguous outcome must survive the next --new-order invocation.
  const hold = submissionHold('MX', 'S2', id, { ...env, LOCAL_SAM_ORDER_RUN: '' });
  hold.assertClear();
  return hold;
}

function cartAction(cart, requested) {
  if (!Array.isArray(cart?.entries) || cart.appliedVouchers?.length || cart.externalServiceEntries?.length ||
      cart.hasTradeIn || cart.hasTradeUp || cart.appliedRewardsPoints > 0) {
    throw Error('BLOCKED: MX_REGISTERED_EXISTING_CART_PRESERVED');
  }
  if (!cart.entries.length) return 'ADD';
  const [item] = cart.entries;
  if (cart.entries.length !== 1 || requested !== sku || item.product?.code !== sku ||
      item.quantity !== 1 || item.serviceEntry || item.isHideForDisplay ||
      cart.totalPrice?.currencyIso !== 'MXN' || cart.totalPrice.value !== 650) {
    throw Error('BLOCKED: MX_REGISTERED_EXISTING_CART_PRESERVED');
  }
  return 'REUSE';
}

module.exports = { directRun, cartAction, autoApprovedTotal };
