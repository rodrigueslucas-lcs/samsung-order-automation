const {randomUUID} = require('node:crypto');

// Every explicit local command owns one journal namespace. Never rotate or
// delete the reconciliation markers from a campaign or another invocation.
const base = {
  MX: ['25002','25004','25005','25010'],
  PE: ['25057','25090','25095','25096','25097','25099','25104'],
  CO: ['24912','24914','24915','24919'],
  CL: ['24786','24817','24818','24822','24823','24824','24825','24826','24831'],
};
function configure(selection, env) {
  delete env.LOCAL_SAM_ORDER_RUN;
  if (!selection['new-order']) return;
  const { id, suite, market, store } = selection;
  if (!id || selection.env !== 'S2' || store !== 'BASE_STORE' || selection.cases.length !== 1 ||
      env.JENKINS_URL || env.BUILD_TAG || env.JENKINS_HOME ||
      (suite === 'QST' && !base[market]?.includes(id.slice(4)))) {
    throw Error('New order requires one supported local Base Store SAM with --env=S2.');
  }
  if (selection.list) return;
  const rewards = id === 'SAM-24915' || id === 'SAM-24825';
  const peRewards = market === 'PE' && suite === 'DST' && id === 'SAM-25098';
  Object.assign(env, {
    LOCAL_SAM_ORDER_RUN: randomUUID(),
    ALLOW_PAYMENT_SUBMIT:'1', ALLOW_ORDER_SUBMIT:'1',
    ALLOW_REWARDS_REDEEM: rewards || peRewards ? '1' : '0',
    ALLOW_PROFILE_WRITE:'0',
    ALLOW_CRONJOB_RUN: market === 'MX' && suite === 'DST' && id === 'SAM-25012' &&
      !env.CI && env.ALLOW_CRONJOB_RUN === '1' ? '1' : '0',
  });
  delete env.CO_REWARDS_RESUME_AT;
  delete env.CL_REWARDS_RESUME_AT;
  if (rewards) {
    env[market + '_REWARDS_AFTER_ORDER'] = selection.cases[0].currentRuntime.orderCode;
    if (market === 'CO' && !env.CO_QST_SKU && !env.CO_QST_PDP_URL) {
      env.CO_QST_SKU = require('../config/markets/co.js').getCoQstConfig({ CO_QST_ENVIRONMENT: selection.env }).sku;
    }
  }
}
function runId(market, environment, id, env = process.env) {
  const run = env.LOCAL_SAM_ORDER_RUN;
  if (!run) return null;
  const target = env.TEST_SUITE === 'P1/QST' ? env[market + '_QST_TARGET_IDS']
    : env.TEST_SUITE === 'DST' ? env.DST_DIRECT_ORDER_ID : null;
  if (environment !== 'S2' || env.ENVIRONMENT !== 'S2' || env.TEST_MARKET !== market ||
      env.TEST_STORE !== 'BASE_STORE' || target !== id || env.JENKINS_URL || env.BUILD_TAG || env.JENKINS_HOME ||
      env.ALLOW_ORDER_SUBMIT !== '1' || env.ALLOW_PAYMENT_SUBMIT !== '1' ||
      !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(run))
    throw Error('LOCAL_SAM_ORDER_SCOPE_MISMATCH');
  return run;
}
function journal(file, market, environment, id, env) {
  const run = runId(market, environment, id, env);
  return run ? file.replace(/\.json$/, '-local-' + run + '.json') : file;
}
module.exports = { configure, runId, journal };
