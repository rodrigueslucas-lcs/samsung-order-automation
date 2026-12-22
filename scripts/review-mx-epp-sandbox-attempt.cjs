// Local operator action after inspecting the cart, history and provider response.
// Preserve the original attempt verbatim. This is not a rejection or a PASS.
const fs = require('node:fs');
const path = require('node:path');
const { getEppConfig } = require('../config/markets/epp');
const sessions = require('../utils/eppSession.cjs');
const { acquireMarketLease } = require('../utils/authMarketLease.cjs');

function archiveReviewedAttempt(at, env, directory, io = fs) {
  if (env.CI || env.JENKINS_URL || env.JENKINS_HOME || env.BUILD_TAG || env.EPP_CI_AUTHORITY_ROOT ||
      env.ALLOW_ORDER_SUBMIT !== '1' || env.ALLOW_PAYMENT_SUBMIT !== '1' ||
      !Number.isFinite(Date.parse(at)) || new Date(at).toISOString() !== at) {
    throw Error('Explicit local staging review required');
  }
  const source = path.join(directory, 'order-attempt-card.json');
  const record = JSON.parse(io.readFileSync(source, 'utf8'));
  if (record.market !== 'MX' || record.environment !== 'S2' || record.kind !== 'card' ||
      record.at !== at || record.status !== 'SUBMITTING' || record.orderCode ||
      record.providerBusinessCode !== 601) throw Error('Attempt does not match the reviewed MX S2 card response');
  const target = path.join(directory, 'reviewed-unconfirmed-card-' + Date.parse(at) + '.json');
  io.copyFileSync(source, target, fs.constants.COPYFILE_EXCL);
  if (!io.readFileSync(target).equals(io.readFileSync(source))) throw Error('Review copy mismatch');
  io.unlinkSync(source);
}

if (require.main === module) {
  const [flag, at] = process.argv.slice(2);
  if (flag !== '--reviewed-601-allow-new-sandbox-order') throw Error('Review flag and exact attempt timestamp required');
  const cfg = getEppConfig('MX', { ENVIRONMENT: 'S2', MX_EPP_PROGRAM: 'pymesmx', MX_EPP_AUTH_SLOT: 'primary' });
  if (cfg.rootUrl.href !== 'https://stg2.shop.samsung.com/mx/multistore/pymesmx/pymesmx/' ||
      cfg.authSlot !== 'primary') throw Error('MX S2 pymesmx FIRST required');
  const release = acquireMarketLease('mx', 'S2', { purpose: 'Review sandbox 601' });
  let lease;
  try {
    lease = sessions.acquireEppLease(cfg);
    archiveReviewedAttempt(at, process.env, sessions.getEppSessionPaths(cfg).directory);
    console.log('MX S2 reviewed 601 preserved as unconfirmed. No payment sent.');
  } finally {
    lease?.release();
    release();
  }
}
module.exports = { archiveReviewedAttempt };
