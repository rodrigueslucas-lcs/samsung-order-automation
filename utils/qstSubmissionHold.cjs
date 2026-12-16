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
  const file = path.join(dir, [environment, market, id].join('-') + '.json');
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
  return { assertClear, begin, confirmed };
}
module.exports = { submissionHold };
