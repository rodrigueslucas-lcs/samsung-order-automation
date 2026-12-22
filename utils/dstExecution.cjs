const path = require('node:path');
const { validateSources } = require('./dstPilot.cjs');
const phase2 = require('../governance/dst-phase2-pilot.json');
const expansion = require('../governance/dst-static-expansion.json');
const { loadOfficialInventory } = require('./officialSmbInventory');

function executionPlan(argv, env = process.env, { directId } = {}) {
  const market = String(argv[0] || '').toUpperCase();
  if (!['MX', 'PE', 'CO', 'CL'].includes(market)) throw new Error('DST_MARKET_REQUIRED: MX, PE, CO or CL.');
  const options = {};
  for (let index = 1; index < argv.length; index++) {
    const key = argv[index];
    if (key === '--list') { options.list = true; continue; }
    if (!['--store', '--priority', '--ids'].includes(key) || !argv[index + 1] || argv[index + 1].startsWith('--') || options[key]) throw new Error(`DST_INVALID_ARGUMENT: ${key}`);
    options[key] = argv[++index];
  }
  const store = String(options['--store'] || '').toUpperCase();
  const priority = String(options['--priority'] || '').toUpperCase();
  if (!['BASE_STORE', 'EPP'].includes(store) || !['P1', 'P2'].includes(priority)) throw new Error('DST_SCOPE_REQUIRED: explicit --store BASE_STORE|EPP and --priority P1|P2.');
  const environment = String(env.DST_ENVIRONMENT || 'S2').toUpperCase();
  if (!['S1', 'S2'].includes(environment)) throw new Error('DST_STAGING_REQUIRED: S1 or S2.');
  const ids = [...new Set(String(options['--ids'] || env.DST_TARGET_IDS || '').split(/[\s,;]+/).filter(Boolean))];
  if (!ids.length) throw new Error('DST_TARGET_REQUIRED: explicit official IDs; full campaigns remain disabled.');
  validateSources();
  // Only the pilot fallback consumes the legacy template inventory.
  let official;
  const cases = ids.map(id => {
    // New DST definitions were reconciled against the current detailed export.
    // The legacy QST inventory has priority drift (e.g. CO SAM-24882); it must
    // not silently reclassify these reviewed DST cases or change QST scope.
    const reviewed = expansion.cases.find(entry => entry.id === id && entry.market === market && entry.store === store);
    if (reviewed) {
      if (reviewed.priority !== priority) throw new Error(`DST_OFFICIAL_SELECTION_MISMATCH: ${id}`);
      return reviewed;
    }
    official ??= loadOfficialInventory().markets[market].contexts[store].rows;
    const row = official.find(row => (row.officialId || row.sourceRowKey) === id);
    if (!row || row.priority !== priority) throw new Error(`DST_OFFICIAL_SELECTION_MISMATCH: ${id}`);
    const entry = phase2.cases.find(entry => entry.id === id && entry.market === market && entry.store === store);
    if (!entry) throw new Error(`DST_NOT_IMPLEMENTED: ${id}; no legacy or QST fallback. Source row ${row.sourceRowKey}.`);
    if (entry.environmentRequired === 'S2_AND_PREQA2' && environment !== 'S2') throw new Error(`DST_ENVIRONMENT_REQUIRED: ${id} needs S2 and verified PreQA2.`);
    return entry;
  });
  const artifact = path.resolve('test-results/dst', market.toLowerCase(), store.toLowerCase(), priority.toLowerCase(), `${Date.now()}-${process.pid}`);
  const writeCases = cases.filter(entry => entry.writesProfile === true);
  if (env.ALLOW_PROFILE_WRITE === '1' && writeCases.length && writeCases.length !== cases.length) throw new Error('DST_PROFILE_WRITE_SELECTION_MUST_BE_EXPLICIT: do not mix profile-write and read-only cases.');
  const childEnv = { ...env };
  // A campaign may expand to one ID, or inherit an operator's shell flags.
  // Authorize only the exact single case and sandbox market reviewed for that case.
  const orderCase = cases.length === 1 && (
    (market === 'CO' && directId === 'SAM-24917' && cases[0].kind === 'order-email' && env.VALIDATE_ORDER_EMAIL === '1') ||
    (market === 'CL' && directId === 'SAM-24827' && cases[0].kind === 'order-email' && env.VALIDATE_ORDER_EMAIL === '1') ||
    (market === 'MX' && directId === 'SAM-25008' && cases[0].kind === 'order-email' && env.VALIDATE_ORDER_EMAIL === '1') ||
    (market === 'PE' && directId === 'SAM-25091' && cases[0].kind === 'store-pickup') ||
    (market === 'PE' && directId === 'SAM-25098' && cases[0].kind === 'rewards-payment' && env.ALLOW_REWARDS_REDEEM === '1') ||
    (market === 'PE' && directId === 'SAM-25100' && cases[0].kind === 'order-email' && env.VALIDATE_ORDER_EMAIL === '1') ||
    (market === 'PE' && directId === 'SAM-25101' && cases[0].kind === 'review-order') ||
    (market === 'PE' && directId === 'SAM-25102' && cases[0].kind === 'track-order') ||
    (market === 'MX' && directId === 'SAM-24966' && cases[0].kind === 'my-orders') ||
    (market === 'CO' && directId === 'SAM-24877' && cases[0].kind === 'my-orders') ||
    (market === 'MX' && directId === 'SAM-24997' && cases[0].kind === 'home-delivery') ||
    (market === 'MX' && directId === 'SAM-24998' && cases[0].kind === 'store-pickup') ||
    (market === 'MX' && directId === 'SAM-25012' && cases[0].kind === 'order-process') ||
    (market === 'CO' && directId === 'SAM-24921' && cases[0].kind === 'order-process') ||
    (market === 'MX' && directId === 'SAM-25007' && cases[0].kind === 'order-confirmation') ||
    (market === 'MX' && directId === 'SAM-25003' && cases[0].kind === 'debit-card') ||
    (market === 'MX' && directId === 'SAM-25009' && cases[0].kind === 'review-order') ||
    (market === 'CO' && directId === 'SAM-24913' && cases[0].kind === 'debit-card') ||
    (market === 'CO' && directId === 'SAM-24918' && cases[0].kind === 'review-order') ||
    (market === 'CO' && directId === 'SAM-24907' && cases[0].kind === 'home-delivery') ||
    (market === 'CO' && directId === 'SAM-24908' && cases[0].kind === 'store-pickup') ||
    (market === 'CO' && directId === 'SAM-24916' && cases[0].kind === 'order-confirmation') ||
    (market === 'CL' && directId === 'SAM-24828' && cases[0].kind === 'guest-opinion') ||
    (market === 'CL' && directId === 'SAM-24829' && cases[0].kind === 'track-order')
  );
  const receipt = cases.length === 1 && require('./dstEppReceipt.cjs').isReceipt(cases[0]) &&
    (cases[0].kind !== 'order-email' || env.VALIDATE_ORDER_EMAIL === '1');
  const submit = !options.list && ((store === 'BASE_STORE' && orderCase) || receipt) &&
    directId === cases[0].id && options['--ids'] === directId &&
    priority === 'P2' && env.DST_ENVIRONMENT === 'S2' &&
    env.ALLOW_ORDER_SUBMIT === '1' && env.ALLOW_PAYMENT_SUBMIT === '1';
  if (store === 'EPP') {
    delete childEnv.EPP_RUN_ID;
    if (submit) childEnv.EPP_RUN_ID = require('node:crypto').randomUUID();
  }
  for (const candidate of ['MX', 'PE', 'CO', 'CL']) {
    delete childEnv[`${candidate}_QST_ENVIRONMENT`];
    childEnv[`${candidate}_AUTH_AUTO_RENEW`] = '0';
  }
  Object.assign(childEnv, {
    TEST_MARKET: market, TEST_SUITE: 'DST', TEST_STORE: store, DST_PRIORITY: priority,
    ENVIRONMENT: environment, [`${market}_QST_ENVIRONMENT`]: environment, BACKOFFICE_ENV: environment.toLowerCase(),
    ALLOW_PAYMENT_SUBMIT: submit ? '1' : '0', ALLOW_ORDER_SUBMIT: submit ? '1' : '0',
    DST_DIRECT_ORDER_ID: submit ? directId : '',
    DST_DIRECT_LOGIN_ID: !options.list && directId &&
      options['--ids'] === directId && priority === 'P2' && env.DST_ENVIRONMENT === 'S2' &&
      env.BROWSER_MODE === 'headed' && cases.length === 1 && (
        (store === 'BASE_STORE' && directId === { CL: 'SAM-24805', PE: 'SAM-25077' }[market] && cases[0].kind === 'cart-logout') ||
        (store === 'EPP' && (
          (directId === { CO: 'SAM-24926', MX: 'SAM-25017' }[market] && cases[0].kind === 'epp-login') ||
          (directId === { MX: 'SAM-25031', CL: 'SAM-24849', PE: 'SAM-25122', CO: 'SAM-24939' }[market] &&
            cases[0].kind === 'epp-cart-logout')
        ))
      ) ? directId : '',
    DST_DIRECT_TRADE_ID: !options.list && directId && options['--ids'] === directId && cases.length === 1 &&
      priority === 'P2' && env.DST_ENVIRONMENT === 'S2' && (
        (store === 'BASE_STORE' && cases[0].kind === 'pdp-trade-in' &&
          directId === { MX: 'SAM-24980', CO: 'SAM-24891', CL: 'SAM-24800' }[market]) ||
        (market === 'CO' && cases[0].kind === 'trade-in' &&
          directId === { BASE_STORE: 'SAM-24894', EPP: 'SAM-24937' }[store])
      ) ? directId : '',
    ALLOW_REWARDS_REDEEM: submit && directId === 'SAM-25098' ? '1' : '0',
    ALLOW_PROFILE_WRITE: !options.list && env.ALLOW_PROFILE_WRITE === '1' && writeCases.length === cases.length ? '1' : '0',
    ENABLE_ALLURE: '0', MX_QST_HEADLESS: env.BROWSER_MODE === 'headed' ? '0' : '1',
    PLAYWRIGHT_JSON_OUTPUT_FILE: path.join(artifact, 'results.json'),
    PLAYWRIGHT_HTML_OUTPUT_DIR: path.join(artifact, 'html'), SMB_EVIDENCE_DIR: path.join(artifact, 'evidence'),
  });
  // Account screens must not be copied into Playwright failure snapshots.
  if (childEnv.DST_DIRECT_LOGIN_ID || childEnv.DST_DIRECT_TRADE_ID) childEnv.PLAYWRIGHT_NO_COPY_PROMPT = '1';
  return { market, store, priority, environment, cases, artifact, list: Boolean(options.list), childEnv, submit,
    command: [require.resolve('@playwright/test/cli'), 'test', ...new Set(cases.map(c => c.spec)),
      '--project=chromium', '--workers=1', '--retries=0', '--grep', `(?:${ids.join('|')})\\b`,
      '--output', path.join(artifact, 'playwright'), ...(options.list ? ['--list', '--reporter=list'] : [])] };
}

module.exports = { executionPlan };
