const fs = require('node:fs');
const path = require('node:path');
const { leaseDirectory } = require('./authMarketLease.cjs');

// Non-secret S2 reconciliation markers survive a Jenkins workspace cleanup.
// Never expire a marker by time, a new build, or a new authentication.
function submissionHold(market, environment, id, env = process.env) {
  if (!/^(MX|PE|CO|CL)$/.test(market) || !/^SAM-\d{5}$/.test(id) || !['S1','S2'].includes(environment)) {
    throw Error('QST_SUBMISSION_SCOPE_REQUIRED');
  }
  const dir = path.resolve(leaseDirectory(env), '..', 'QstSubmissionHolds');
  const file = require('./localSamOrder.cjs').journal(
    path.join(dir, [environment, market, id].join('-') + '.json'), market, environment, id, env);
  const blocked = 'BLOCKED: ' + market + ' ' + id + ' prior submission requires reconciliation before another order';
  let owner;
  function assertClear() {
    try { fs.statSync(file); }
    catch (error) { if (error.code === 'ENOENT') return; throw error; }
    throw Error(blocked);
  }
  function begin() {
    fs.mkdirSync(dir, { recursive: true });
    const record = JSON.stringify({ market, environment, id, startedAt: new Date().toISOString(), attempt: require('node:crypto').randomUUID() });
    try { fs.writeFileSync(file, record, { flag: 'wx', mode: 0o600 }); }
    catch (error) { if (error.code === 'EEXIST') throw Error(blocked); throw error; }
    owner = record;
  }
  function confirmed(orderCode) {
    if (!owner || !new RegExp('^' + market + '\\d{6}-\\d{8}(?:_\\d+)?$').test(orderCode) ||
        fs.readFileSync(file, 'utf8') !== owner) throw Error('QST_CONFIRMATION_OWNERSHIP_REQUIRED');
    fs.unlinkSync(file);
    owner = undefined;
  }
  const { defects, rejectionMessage } = require('./pePaymentDefects.cjs');
  const scoped = defects.filter(d => market === 'PE' && environment === 'S2' && d.id === id);
  function recordKnownRejection(error) {
    const defect = scoped.find(d => error?.code === d.signature);
    if (!defect) throw error;
    if (!owner || fs.readFileSync(file, 'utf8') !== owner) throw Error('QST_REJECTION_OWNERSHIP_REQUIRED');
    // Keep the original hold continuously present, even on a failed write.
    const updated = JSON.stringify({ ...JSON.parse(owner), source: defect.signature });
    const temp = file + '.' + require('node:crypto').randomUUID() + '.tmp';
    fs.writeFileSync(temp, updated, { flag: 'wx', mode: 0o600 });
    try { fs.renameSync(temp, file); } finally { fs.rmSync(temp, { force: true }); }
    owner = undefined;
    throw Error(rejectionMessage(defect));
  }
  function assertNoKnownRejection() {
    if (!scoped.length) return;
    let prior;
    try { prior = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return; }
    if (prior?.market !== market || prior.environment !== environment || prior.id !== id) return;
    // PE #17 was independently verified against the archived Cash POST.
    let source = prior.source === 'PE17-business-601-no-confirmation' ? 'PE_S2_PAGO_EFECTIVO_601' : prior.source;
    // The pre-signature SAM-25097 marker retained in PE #21 is single-use
    // evidence. Its original pe-card-1797282157369 trace proves pe-Bancapor
    // POST 601 without a handoff. Never infer this from a generic hold alone.
    if (id === 'SAM-25097' && prior.source === 'observed-order-unreconciled' &&
        prior.registeredAt === '2026-12-16T12:40:24.929Z' &&
        Object.keys(prior).length === 5) source = 'PE_S2_SAFETYPAY_601';
    const defect = scoped.find(d => d.signature === source);
    if (defect) {
      const error = Error(rejectionMessage(defect, true));
      error.retained = { signature: defect.signature, registeredAt: prior.registeredAt, source: prior.source };
      throw error;
    }
  }
  function hasRetainedCo22Attempt() {
    if (market !== 'CO' || environment !== 'S2' || id !== 'SAM-24912') return false;
    let prior;
    try { prior = JSON.parse(fs.readFileSync(file, 'utf8')); }
    catch (error) { if (error.code === 'ENOENT') return false; throw error; }
    return prior?.market === market && prior.environment === environment && prior.id === id &&
      prior.source === 'CO22-response-lost' && prior.registeredAt === '2026-12-16T12:40:24.920Z' &&
      Object.keys(prior).length === 5;
  }
  function hasRetainedMxCashAttempt() {
    if (market !== 'MX' || environment !== 'S2' || id !== 'SAM-25005') return false;
    let prior;
    try { prior = JSON.parse(fs.readFileSync(file, 'utf8')); }
    catch (error) { if (error.code === 'ENOENT') return false; throw error; }
    // Only the attempt correlated with the Mercado Pago 500 in Kibana.
    return prior?.market === market && prior.environment === environment && prior.id === id &&
      prior.source === 'MX_S2_CASH_601_UNRECONCILED' && prior.startedAt === '2026-12-15T13:26:04.102Z' &&
      typeof prior.attempt === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(prior.attempt) &&
      Object.keys(prior).length === 6;
  }
  return { assertClear, begin, confirmed, recordKnownRejection, assertNoKnownRejection, hasRetainedCo22Attempt, hasRetainedMxCashAttempt };
}
module.exports = { submissionHold };
