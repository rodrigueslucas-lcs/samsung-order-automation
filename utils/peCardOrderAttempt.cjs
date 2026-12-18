const fs = require('node:fs'), path = require('node:path');
const { requirePaymentSubmitOptIn } = require('./destructiveGuards');
function scope(config, id = 'SAM-25095', env = process.env) {
  if (!['SAM-25057', 'SAM-25090', 'SAM-25091', 'SAM-25098', 'SAM-25095', 'SAM-25096', 'SAM-25097', 'SAM-25099', 'SAM-25100', 'SAM-25101', 'SAM-25102', 'SAM-25104'].includes(id)) throw Error('PE_CARD_SCENARIO_NOT_APPROVED');
  if (['SAM-25090', 'SAM-25091', 'SAM-25098', 'SAM-25100', 'SAM-25101', 'SAM-25102', 'SAM-25104'].includes(id) && config.environment !== 'S2') throw Error('PE_CARD_STAGING_REQUIRED');
  const root = new URL(config.baseUrl);
  const hosts = { S1: 'stg.shop.samsung.com', S2: 'stg2.shop.samsung.com' };
  if (!hosts[config.environment] || root.protocol !== 'https:' || root.hostname !== hosts[config.environment] ||
      root.pathname.replace(/\/+$/, '') !== '/pe' || root.port || root.username || root.password) throw Error('PE_CARD_STAGING_REQUIRED');
  return require('./localSamOrder.cjs').journal(path.resolve('playwright/.auth', `pe-${config.environment.toLowerCase()}-card-${id}.json`), 'PE', config.environment, id, env);
}
function assertAvailable(config, { io = fs, env = process.env, now = Date.now, id = 'SAM-25095' } = {}) {
  requirePaymentSubmitOptIn(env);
  const file = scope(config, id, env);
  if (!io.existsSync(file)) return;
  const record = JSON.parse(io.readFileSync(file, 'utf8'));
  if (record.market !== 'PE' || record.environment !== config.environment || record.id !== id) throw Error('PE_CARD_ATTEMPT_IDENTITY_MISMATCH');
  if (record.status !== 'CONFIRMED' || !/^PE\d{6}-\d{8}(?:_\d+)?$/.test(record.orderCode || '')) {
    throw Error('PE_CARD_ATTEMPT_UNRESOLVED_RECONCILE_BEFORE_CART_OR_SUBMIT');
  }
  io.renameSync(file, file.replace(/\.json$/, `-confirmed-${record.orderCode}-${now()}.json`));
}
function begin(page, config, { io = fs, env = process.env, now = () => new Date().toISOString(), id = 'SAM-25095' } = {}) {
  assertAvailable(config, { io, env, id });
  const file = scope(config, id, env), url = new URL(page.url());
  if (url.origin !== new URL(config.baseUrl).origin || url.pathname !== '/pe/checkout/one' ||
      url.searchParams.get('step') !== 'CHECKOUT_STEP_PAYMENT') throw Error('PE_CARD_PAYMENT_ROUTE_REQUIRED');
  let record = { market: 'PE', environment: config.environment, id, status: 'SUBMITTING', at: now() };
  io.mkdirSync(path.dirname(file), { recursive: true });
  io.writeFileSync(file, JSON.stringify(record), { flag: 'wx' });
  return {
    candidate(code) {
      if (!/^PE\d{6}-\d{8}(?:_\d+)?$/.test(code || '') || record.status !== 'SUBMITTING') throw Error('PE_PAYMENT_REFERENCE_INVALID');
      record = { ...record, candidateOrderCode: code }; io.writeFileSync(file, JSON.stringify(record));
    },
    observe(code) {
      if (!/^PE\d{6}-\d{8}(?:_\d+)?$/.test(code || '') || record.status !== 'SUBMITTING') throw Error('PE_CARD_CAUSAL_ORDER_REQUIRED');
      record = { ...record, status: 'OBSERVED_ORDER', orderCode: code }; io.writeFileSync(file, JSON.stringify(record));
    },
    confirm(code) {
      if (record.status !== 'OBSERVED_ORDER' || record.orderCode !== code) throw Error('PE_CARD_CONFIRMATION_MISMATCH');
      record = { ...record, status: 'CONFIRMED', confirmedAt: now() }; io.writeFileSync(file, JSON.stringify(record));
    },
  };
}
module.exports = { scope, assertAvailable, begin };
