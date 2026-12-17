const { withVerifiedPublication } = require('../utils/jenkinsP1Admission.cjs');
const { publisherEnvironment } = require('../utils/jenkinsPublisherConfig.cjs');

// Dry run unless the operator supplies both the exact next build and authorization.
async function run([market, flag, sequence, ...rest], request = fetch) {
  if (!/^(MX|CO|CL|PE)$/.test(market) || rest.length ||
    (flag !== undefined && (flag !== '--authorized-destructive' || !/^[1-9]\d*$/.test(sequence)))) {
    throw Error('P1_AUTH_USAGE');
  }
  const config = publisherEnvironment();
  const job = config.JENKINS_URL + '/job/Samsung-SMB-' + market + '/';
  const headers = { Authorization:'Basic ' + Buffer.from(config.JENKINS_USER + ':' + config.JENKINS_API_TOKEN).toString('base64') };
  const call = (suffix, options = {}) => request(job + suffix, {
    ...options, headers, redirect:'manual', signal:AbortSignal.timeout(15000)
  });
  return withVerifiedPublication(market.toLowerCase(), async () => {
    const response = await call('api/json?tree=buildable,inQueue,nextBuildNumber,lastBuild[building]');
    if (!response.ok) throw Error('P1_AUTH_JOB_UNAVAILABLE');
    const state = await response.json();
    if (!state.buildable || state.inQueue !== false || state.lastBuild?.building !== false ||
        !Number.isSafeInteger(state.nextBuildNumber)) throw Error('P1_AUTH_JOB_BUSY');
    if (!flag) return 'READY ' + market + ' S2, next #' + state.nextBuildNumber + ', no build queued';
    if (String(state.nextBuildNumber) !== sequence) throw Error('P1_AUTH_BUILD_CHANGED');
    const body = new URLSearchParams({
      MARKET:market, ENVIRONMENT:'S2', TEST_SUITE:'official-p1', EXECUTION_MODE:'authorized-destructive',
      BROWSER_MODE:'headless', EVIDENCE_MODE:'screenshots-trace-video', AUTH_SOURCE:'session-bundle',
      P1_TARGET_IDS:'', CL_ORDER_CODE:'',
    });
    const result = await call('buildWithParameters', {method:'POST', body});
    if (result.status !== 201 || !/\/queue\/item\/\d+\/?$/.test(result.headers.get('location') || '')) {
      throw Error('P1_AUTH_QUEUE_UNCONFIRMED');
    }
    return 'QUEUED ' + market + ' S2 full official P1';
  });
}
if (require.main === module) run(process.argv.slice(2)).then(console.log).catch(error => {
  const reason = error.code === 'AUTH_BUSY' ? error.code :
    /^P1_AUTH_\w+$/.test(error.message) ? error.message : 'UNCONFIRMED';
  console.error('[jenkins-p1] ' + reason + '. Check Auth Operations and queue before retrying.');
  process.exitCode = 2;
});
module.exports = {run};
