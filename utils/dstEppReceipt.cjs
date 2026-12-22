const receipts = {
  'SAM-25048': ['MX', 'order-email'],
  'SAM-25050': ['MX', 'track-order'],
  'SAM-24867': ['CL', 'order-email'],
  'SAM-24869': ['CL', 'track-order'],
  'SAM-25141': ['PE', 'order-email'],
  'SAM-25143': ['PE', 'track-order'],
  'SAM-24956': ['CO', 'order-email'],
  'SAM-24958': ['CO', 'track-order'],
  'SAM-25019': ['MX', 'my-orders'],
  'SAM-24838': ['CL', 'my-orders'],
  'SAM-24928': ['CO', 'my-orders'],
  'SAM-25111': ['PE', 'my-orders'],
  'SAM-25047': ['MX', 'order-confirmation'],
  'SAM-25049': ['MX', 'review-order'],
  'SAM-24868': ['CL', 'review-order'],
  'SAM-24954': ['CO', 'debit-card'],
  'SAM-24955': ['CO', 'order-confirmation'],
  'SAM-24957': ['CO', 'review-order'],
  'SAM-25142': ['PE', 'review-order'],
  'SAM-24859': ['CL', 'home-delivery'],
  'SAM-24861': ['CL', 'store-pickup'],
  'SAM-24948': ['CO', 'home-delivery'],
  'SAM-24949': ['CO', 'store-pickup'],
  'SAM-25040': ['MX', 'home-delivery'],
  'SAM-25041': ['MX', 'store-pickup'],
  'SAM-25133': ['PE', 'home-delivery'],
  'SAM-25134': ['PE', 'store-pickup'],
  'SAM-24870': ['CL', 'order-process'],
  'SAM-24959': ['CO', 'order-process'],
  'SAM-25051': ['MX', 'order-process'],
  'SAM-25144': ['PE', 'order-process'],
};

function isFollowup(id) {
  return ['order-email', 'track-order'].includes(receipts[id]?.[1]);
}

function isReceipt(entry) {
  const contract = receipts[entry.id];
  return entry.store === 'EPP' && Array.isArray(contract) && contract[0] === entry.market && contract[1] === entry.kind;
}

function assertReceiptRun(info, config, id, env = process.env) {
  const [market, kind] = receipts[id] || [];
  const program = { MX: 'pymesmx', CL: 'alianzas', PE: 'pe_membership_vip', CO: 'co_epp_agre' }[market];
  const root = 'https://stg2.shop.samsung.com/' + market?.toLowerCase() + '/multistore/' + program + '/' + program + '/';
  if ((kind === 'order-email' && env.VALIDATE_ORDER_EMAIL !== '1') || !program || config.market !== market || config.program !== program || config.environment !== 'S2' ||
      config.authSlot !== 'primary' || config.rootUrl.href !== root || config.cartUrl.href !== root + 'cart' ||
      env.TEST_STORE !== 'EPP' || env.TEST_SUITE !== 'DST' || env.DST_PRIORITY !== 'P2' ||
      env.TEST_MARKET !== market || env.DST_ENVIRONMENT !== 'S2' || env.ENVIRONMENT !== 'S2' ||
      env.DST_DIRECT_ORDER_ID !== id || env.ALLOW_PAYMENT_SUBMIT !== '1' || env.ALLOW_ORDER_SUBMIT !== '1' ||
      env.EPP_RESUME_PENDING_ORDER === '1' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(env.EPP_RUN_ID) ||
      !info.title.startsWith(id + ' ') || info.retry || info.repeatEachIndex ||
      !isReceipt({ id, market, kind, store: 'EPP' })) {
    throw Error('BLOCKED: DST_EPP_DIRECT_S2_RECEIPT_REQUIRED');
  }
}

module.exports = { isFollowup, isReceipt, assertReceiptRun };
