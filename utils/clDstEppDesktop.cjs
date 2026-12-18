const { problems } = require('../flows/smb/qstDesktop.cjs');

const stages = ['home', 'plp', 'pdp', 'cart', 'contact', 'delivery', 'payment'];
const root = 'https://stg2.shop.samsung.com/cl/multistore/alianzas/alianzas/';

function assertScope(config, info, env = process.env) {
  if (!info.title.startsWith('SAM-24850 ') || config.market !== 'CL' || config.environment !== 'S2' ||
      config.authSlot !== 'primary' || config.program !== 'alianzas' || config.rootUrl.href !== root ||
      config.cartUrl.href !== root + 'cart' || env.DST_ENVIRONMENT !== 'S2' ||
      env.ALLOW_PAYMENT_SUBMIT === '1' || env.ALLOW_ORDER_SUBMIT === '1') {
    throw Error('CL_EPP_DESKTOP_REQUIRES_NON_FINANCIAL_S2_ALIANZAS');
  }
  if (!config.sku || !config.pdpUrl?.href.startsWith(root + 'p/')) {
    throw Error('BLOCKED: CL_EPP_DESKTOP_PRODUCT_REQUIRED');
  }
}

function findings(stage, data) {
  const issues = problems(stage, data);
  if (!data.visibleElements) issues.push('empty page');
  if (stage === 'plp' && !data.images) issues.push('missing images');
  return issues;
}

function validateJourney(rows) {
  if (rows.length !== stages.length || rows.some(({ stage }, index) => stage !== stages[index])) {
    throw Error('CL_EPP_DESKTOP_INCOMPLETE_JOURNEY');
  }
  const errors = rows.flatMap(({ stage, issues }) => issues.map(issue => stage + ' - ' + issue));
  if (errors.length) throw Error('CL_EPP_DESKTOP_VISUAL_FAILURE ' + errors.join(', '));
}

module.exports = { assertScope, findings, validateJourney };
