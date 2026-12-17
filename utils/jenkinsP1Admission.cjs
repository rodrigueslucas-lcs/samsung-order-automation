const fs = require('node:fs');
const crypto = require('node:crypto');
const path = require('node:path');
const { isDeepStrictEqual } = require('node:util');
const { readCycles, SLOTS } = require('./authOperationsStore.cjs');
const { verificationReceipts } = require('../scripts/auth-operations-dashboard.cjs');
const { sessionContentHash } = require('./authBundleContent.cjs');
const { readCheckpoint, sessionBundlePath } = require('./authKeepAliveRunner.cjs');
const { acquireMarketLease } = require('./authMarketLease.cjs');
const { jenkinsBuildsIdle } = require('./authJenkinsActivity.cjs');

function requireReady(condition, reason) {
  if (!condition) throw new Error('P1_AUTH_' + reason);
}

// Admission is read-only. Never start a refresh or fall back to a different slot.
function checkPublication({market, bytes, state, receipts, cycles, current, now}) {
  requireReady(Object.hasOwn(SLOTS, market), 'MARKET');
  const digest = data => crypto.createHash('sha256').update(data).digest('hex');
  const { integrity, ...bundle } = JSON.parse(bytes.toString('utf8'));
  requireReady(bundle.market === market.toUpperCase() && bundle.environment === 'S2', 'SCOPE');
  requireReady(integrity?.sha256 === digest(JSON.stringify(bundle)), 'INTEGRITY');
  requireReady(state.publishedFileHash === digest(bytes) &&
    state.publishedContentHash === sessionContentHash(bundle), 'NOT_PUBLISHED');
  for (const slot of SLOTS[market]) {
    const proof = receipts.find(r => r.market === market && r.environment === 'S2' && r.slot === slot);
    const at = Date.parse(proof?.at);
    // Same two default 15-minute cycles as the Auth Operations dashboard.
    requireReady(at <= now && now - at <= 1800000, slot + '_STALE');
    requireReady(!state.human?.[slot] && !state.securityBlocks?.[slot] && !state.pendingClose?.[slot], slot + '_GATE');
    const latest = cycles.filter(c => c.environment === 'S2').flatMap(c => [
      ...c.events.filter(e => e.kind === 'identity'),
      ...c.identities.map(r => ({...r, at:c.finishedAt || c.startedAt})),
    ]).filter(e => e.market === market && e.slot === slot && e.status !== 'BUSY' && Date.parse(e.at) >= at)
      .sort((a,b) => Date.parse(a.at)-Date.parse(b.at)).at(-1);
    requireReady(!latest || ['HEALTHY','RECOVERED','REFRESHED'].includes(latest.status), slot + '_NOT_READY');
    const source = current(slot);
    requireReady(source.storageState && source.sessionStorage &&
      isDeepStrictEqual(bundle[slot], source), slot + '_REPACKAGE');
  }
  if (SLOTS[market].includes('second')) {
    requireReady(!isDeepStrictEqual(bundle.primary, bundle.second), 'DUPLICATE_SLOT');
  }
  return true;
}

function verifyPublication(market) {
  const {cycles,corrupt} = readCycles({environment:'S2'});
  requireReady(!corrupt, 'INVALID_HISTORY');
  return checkPublication({
    market, cycles, now:Date.now(), receipts:verificationReceipts(process.cwd(),'S2'),
    bytes:fs.readFileSync(sessionBundlePath(market,'S2')), state:readCheckpoint(market,'S2'),
    current(slot) {
      const prefix = path.resolve('playwright/.auth', market + '-s2-' + (slot === 'second' ? 'second-' : ''));
      const read = name => JSON.parse(fs.readFileSync(prefix + name + '.json','utf8'));
      return {storageState:read('user'),sessionStorage:read('session-storage')};
    },
  });
}

async function withVerifiedPublication(market, enqueue, {
  acquire = acquireMarketLease, activity = jenkinsBuildsIdle, verify = verifyPublication,
} = {}) {
  requireReady(Object.hasOwn(SLOTS, market), 'MARKET');
  const release = acquire(market, 'S2');
  try {
    requireReady((await activity(process.env,{markets:[market]})).idle === true, 'BUSY');
    requireReady(verify(market) === true, 'UNPROVEN');
    return await enqueue();
  } finally { release(); }
}
module.exports = {checkPublication,verifyPublication,withVerifiedPublication};
