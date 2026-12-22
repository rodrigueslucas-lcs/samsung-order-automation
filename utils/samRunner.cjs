const path = require('node:path');
const crypto = require('node:crypto');
const { executionPlan } = require('./dstExecution.cjs');
const { buildRun } = require('../scripts/run-epp-qst.cjs');
const qst = require('../governance/qst-implementation.json').cases;
const dst = require('../governance/dst-static-expansion.json').cases.filter(row => row.priority === 'P2');
const { mxScopeExclusion } = require('./mxQstScope.cjs');
const { supportsPause } = require('./samRunnerPause.cjs');

function parse(argv) {
  const [mode, ...args] = argv;
  if (!['sam','qst','dst'].includes(mode)) throw Error('Expected sam, qst or dst.');
  const opt = {};
  if (mode === 'sam') {
    opt.id = args.shift()?.toUpperCase();
    if (!/^SAM-\d+$/.test(opt.id || '')) throw Error('Expected one official SAM ID.');
  }
  for (const arg of args) {
    const match = /^--(market|store|env|suite)=([a-zA-Z1-2_-]+)$/.exec(arg)
      || /^--(resume-rewards)=(\d{13}-\d+)$/.exec(arg)
      || /^--(headed|headless|debug|pause-before-payment|manual-payment|new-order|list)$/.exec(arg);
    if (!match || Object.hasOwn(opt, match[1])) throw Error('Unknown or repeated option.');
    opt[match[1]] = match[2]?.toUpperCase() || true;
  }
  if (mode !== 'sam' && (opt.suite || !opt.market)) throw Error('Suite commands require --market and do not accept --suite.');
  if (opt.headless && (opt.headed || opt.debug || opt['pause-before-payment'])) throw Error('Conflicting browser modes.');
  const environment = opt.env || 'S2';
  if (!['S1','S2'].includes(environment)) throw Error('Staging only: --env=S1 or --env=S2.');
  const store = opt.store?.replace('-', '_') || (opt.id ? undefined : 'BASE_STORE');
  const suite = mode === 'sam' ? opt.suite : mode.toUpperCase();
  const selected = [];
  for (const [name, rows] of [['QST', qst], ['DST', dst]]) {
    if (suite && name !== suite) continue;
    for (const row of rows) {
      if ((opt.id && row.id !== opt.id) || (opt.market && row.market !== opt.market) || (store && store !== row.store)) continue;
      if (name === 'QST' && mxScopeExclusion(row.id)) {
        if (opt.id) throw Error('No executable official case. ' + mxScopeExclusion(row.id).reason);
        console.log('[sam] Official local exclusion: ' + row.id);
        continue;
      }
      selected.push({ ...row, suite: name });
    }
  }
  if (!selected.length) throw Error('No executable official case in this scope. Check ID, market, store and suite.');
  if (new Set(selected.map(c => c.id)).size !== selected.length) throw Error('Ambiguous official ID.');
  const first = selected[0];
  if (opt['manual-payment']) {
    if (opt.id !== 'SAM-24914' || opt.env !== 'S2' || !opt['new-order'] ||
        opt.headless || opt.debug || opt['pause-before-payment']) {
      throw Error('The Addi manual mode requires SAM-24914 --env=S2 --new-order --manual-payment without headless, debug or pause.');
    }
    opt.headed = true;
  }
  if (opt['pause-before-payment'] && (!opt.id || !supportsPause(opt.id))) throw Error('No pre-payment checkpoint for this selection. Use a supported single SAM.');
  if (opt['pause-before-payment'] && opt.id === 'SAM-24914' && environment !== 'S2') throw Error('The Addi payment checkpoint requires S2.');
  return { ...opt, suite: first.suite, market: first.market, store: first.store, environment,
    headed: Boolean(opt.headed || opt.debug || opt['pause-before-payment']), cases: selected };
}

function plan(argv, source = process.env) {
  const selection = parse(argv);
  const { market, environment, store, suite, list, cases, headed, debug, id } = selection;
  const ids = cases.map(entry => entry.id);
  const env = { ...source };
  delete env.PE_REWARDS_RESUME_RUN;
  if (selection['resume-rewards']) {
    if (id !== 'SAM-25098' || selection.env !== 'S2' || !selection.headed || list || debug ||
        selection['new-order'] || env.CI || env.PE_REWARDS_CART_ADDED_AT) {
      throw Error('Rewards recovery requires one local SAM-25098 --env=S2 --headed without --new-order or a cart override.');
    }
    env.PE_REWARDS_RESUME_RUN = selection['resume-rewards'];
  }
  delete env.P1_TARGET_IDS;
  delete env.DST_TARGET_IDS;
  delete env.PWDEBUG;
  delete env.SAM_PAUSE_BEFORE_PAYMENT;
  delete env.SAM_MANUAL_PAYMENT;
  if (selection['manual-payment'] && !list) {
    if (env.CI || env.JENKINS_URL || env.BUILD_TAG || env.JENKINS_HOME) throw Error('The Addi manual mode is local only.');
    env.SAM_MANUAL_PAYMENT = id;
  }
  for (const code of ['MX', 'CL', 'CO', 'PE']) {
    delete env[code + '_QST_TARGET_IDS'];
    delete env[code + '_QST_ENVIRONMENT'];
    delete env[code + '_AUTH_SLOT'];
    env[code + '_AUTH_AUTO_RENEW'] = '0';
  }
  // Only the operator may grant a write. Never inherit a campaign's implicit defaults.
  for (const key of ['ALLOW_PAYMENT_SUBMIT', 'ALLOW_ORDER_SUBMIT', 'ALLOW_REWARDS_REDEEM', 'ALLOW_PROFILE_WRITE', 'ALLOW_CRONJOB_RUN']) {
    env[key] = !list && source[key] === '1' ? '1' : '0';
  }
  require('./localSamOrder.cjs').configure(selection['resume-rewards'] ? { ...selection, 'new-order': true } : selection, env);
  const label = environment === 'S2' ? 'stg2' : 'stg';
  Object.assign(env, {
    ENVIRONMENT: environment, BACKOFFICE_ENV: environment.toLowerCase(),
    TEST_ENV: environment + '/' + label.toUpperCase(), TEST_MARKET: market, TEST_STORE: store,
    [market + '_QST_ENVIRONMENT']: environment,
    [market + '_QST_HEADLESS']: headed ? '0' : '1',
    [market + '_STOREFRONT_URL']: 'https://' + label + '.shop.samsung.com/' + market.toLowerCase() + '/',
    MX_QST_HEADLESS: headed ? '0' : '1', BROWSER_MODE: headed ? 'headed' : 'headless',
    ENABLE_ALLURE: '0', PW_TRACE: '0', PW_VIDEO: '0'
  });
  if (id === 'SAM-24784' && env.CL_QST_HOME_LOGIN === 'interactive') env.PLAYWRIGHT_NO_COPY_PROMPT = '1';
  if (id === 'SAM-25055' && env.PE_QST_HOME_LOGIN === 'interactive') env.PLAYWRIGHT_NO_COPY_PROMPT = '1';
  if (id === 'SAM-24962' && env.MX_QST_HOME_LOGIN === 'interactive') env.PLAYWRIGHT_NO_COPY_PROMPT = '1';
  delete env.MX_QST_DIRECT_LOGOUT_ID;
  if (env.MX_QST_CART_LOGOUT === 'interactive') {
    if (list || id !== 'SAM-24986') {
      delete env.MX_QST_CART_LOGOUT;
    } else {
      if (selection.env !== 'S2' || !selection.headed || debug || env.CI || env.JENKINS_URL || env.BUILD_TAG || env.JENKINS_HOME) {
        throw Error('Interactive MX logout requires a local SAM-24986 --env=S2 --headed run.');
      }
      env.MX_QST_DIRECT_LOGOUT_ID = id;
      env.PLAYWRIGHT_NO_COPY_PROMPT = '1';
    }
  }
  if (id === 'SAM-25016' && environment === 'S2') env.MX_QST_STICKY_IDENTITY ??= 'guest';
  if (selection['pause-before-payment'] && !list) env.SAM_PAUSE_BEFORE_PAYMENT = id;
  let command, output, runtime;
  if (suite === 'DST') {
    env.DST_ENVIRONMENT = environment;
    delete env.DST_DIRECT_MX_SUMMARY_ID;
    delete env.DST_MX_SUMMARY_IDENTITY;
    if (!list && id === 'SAM-24973' && market === 'MX' && store === 'BASE_STORE') {
      const identity = source.DST_MX_SUMMARY_IDENTITY || 'guest';
      if (!['guest', 'registered'].includes(identity)) throw Error('Unknown MX summary identity.');
      env.DST_MX_SUMMARY_IDENTITY = identity;
      if (identity === 'registered') {
        if (selection.env !== 'S2' || (source.DST_ENVIRONMENT && source.DST_ENVIRONMENT !== 'S2') ||
            (source.MX_AUTH_SLOT || 'primary') !== 'primary' || debug || source.PWDEBUG || source.DEBUG ||
            env.CI || env.JENKINS_URL || env.JENKINS_HOME || env.BUILD_TAG || env.AUTH_MARKET_LEASE ||
            ['PAYMENT_SUBMIT', 'ORDER_SUBMIT', 'REWARDS_REDEEM', 'PROFILE_WRITE', 'CRONJOB_RUN']
              .some(key => env['ALLOW_' + key] !== '0')) {
          throw Error('Registered MX summary requires a direct local SAM-24973 --env=S2 with no write grants.');
        }
        env.DST_DIRECT_MX_SUMMARY_ID = id;
        env.PLAYWRIGHT_NO_COPY_PROMPT = '1';
      }
    }
    // The general pymesmx fixture is a phone. Eco Renueva requires a TV.
    // Keep explicit product choices intact, including incomplete overrides.
    if (id === 'SAM-25027' && market === 'MX' && store === 'EPP' && environment === 'S2' &&
        !list && !env.MX_EPP_QST_SKU && !env.MX_EPP_QST_PDP_URL) {
      const config = require('../config/markets/epp').getEppConfig('MX', env);
      if (config.program === 'pymesmx' && config.authSlot === 'primary' &&
          config.rootUrl.href === 'https://stg2.shop.samsung.com/mx/multistore/pymesmx/pymesmx/') {
        env.MX_EPP_QST_SKU = 'QN85QN85BAFXZX';
        env.MX_EPP_QST_PDP_URL = new URL('p/' + env.MX_EPP_QST_SKU, config.rootUrl).href;
      }
    }
    // Suite expansion also produces --ids. Only a literal individual SAM can
    // provide the direct selection required by guarded order scenarios.
    const explicitS2 = (selection.env === 'S2' || source.DST_ENVIRONMENT === 'S2')
      && (!source.DST_ENVIRONMENT || source.DST_ENVIRONMENT === 'S2') && environment === 'S2';
    const run = executionPlan([market, '--store', store, '--priority', 'P2', '--ids', ids.join(','), ...(list ? ['--list'] : [])],
      env, id && explicitS2 ? { directId: id } : undefined);
    if ((selection['new-order'] || selection['resume-rewards']) && !list && !run.submit)
      throw Error('New order requires a supported direct DST case and its specific opt-ins.');
    command = run.command;
    runtime = run.childEnv;
    output = run.artifact;
  } else {
    env[market + '_QST_TARGET_IDS'] = ids.join(',');
    if (store === 'EPP') {
      delete env.QST_DIRECT_EPP_LOGIN_ID;
      const option = market + '_EPP_QST_LOGIN';
      const interactive = !list && id && ['CL', 'PE'].includes(market) &&
        id === require('../flows/smb/dstEppLogin.cjs').forQst(market).id && env[option] === 'interactive';
      if (interactive) {
        if (selection.env !== 'S2' || !headed || debug || source.PWDEBUG || env.DEBUG ||
            env.CI || env.JENKINS_URL || env.JENKINS_HOME || env.BUILD_TAG || env.EPP_CI_AUTHORITY_ROOT ||
            env.EPP_CI_PRIVATE_EVIDENCE || env.EPP_SESSION_BUNDLE_FILE || env.EPP_AUTH_PREFLIGHT === '1' ||
            env.AUTH_MARKET_LEASE || env.EPP_LEASE_TOKEN ||
            ['PROFILE_WRITE','ORDER_SUBMIT','PAYMENT_SUBMIT','REWARDS_REDEEM','CRONJOB_RUN']
              .some(key => env['ALLOW_' + key] !== '0')) {
          throw Error('Interactive QST EPP login requires one local --env=S2 --headed SAM with no write grants or session import.');
        }
        env.QST_DIRECT_EPP_LOGIN_ID = id;
        env.PLAYWRIGHT_NO_COPY_PROMPT = '1';
      } else if (env[option] === 'interactive') delete env[option];
      // No saved EPP product or checkout fixture is needed for interactive Home.
      ({command, output, env:runtime} = buildRun(market, list ? ['--list'] : [], env,
        interactive ? { readData: () => null } : undefined));
      if (list) command.push('--reporter=list');
    } else {
      // Use the same official Playwright projects as CI. Campaign wrappers may
      // enable payment unconditionally and clean shared reports, so avoid them here.
      output = path.resolve('test-results/sam', market.toLowerCase(), environment.toLowerCase(), crypto.randomUUID());
      runtime = { ...env, TEST_SUITE: 'P1/QST', CL_QST_AUTH_FIRST: !id && market === 'CL' ? '1' : '0',
        [market + '_QST_ARTIFACT_DIR']: output,
        PLAYWRIGHT_JSON_OUTPUT_FILE: path.join(output, 'results.json'),
        PLAYWRIGHT_HTML_OUTPUT_DIR: path.join(output, 'html'), SMB_EVIDENCE_DIR: path.join(output, 'evidence') };
      if (market === 'MX') runtime.PREQA2_CDP_URL ||= 'http://127.0.0.1:9223';
      command = [require.resolve('@playwright/test/cli'), 'test', ...new Set(cases.map(row => row.spec)),
        '--workers=1', '--retries=0', '--grep', '(?:' + ids.join('|') + ')\\b', '--output', path.join(output, 'playwright')];
      if (list) command.push('--list', '--reporter=list');
    }
  }
  // The default config retains failed traces. A local interactive login or a
  // card form must never end up inside a debug bundle.
  if (!list) command.push('--trace=off');
  if (!list && debug) command.push('--debug');
  else if (!list && headed) command.push('--headed');
  return { ...selection, command, output, env:runtime };
}
module.exports = { parse, plan };
