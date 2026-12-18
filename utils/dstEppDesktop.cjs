const { problems } = require('../flows/smb/qstDesktop.cjs');

const stages = ['home', 'plp', 'pdp', 'cart', 'contact', 'delivery', 'payment'];

function findings(stage, data) {
  const issues = problems(stage, data);
  if (!data.visibleElements) issues.push('empty page');
  if (stage === 'plp' && !data.images) issues.push('missing images');
  return issues;
}

function validateJourney(rows, market) {
  if (rows.length !== stages.length || rows.some(({ stage }, index) => stage !== stages[index])) {
    throw Error(market + '_EPP_DESKTOP_INCOMPLETE_JOURNEY');
  }
  const errors = rows.flatMap(({ stage, issues }) => issues.map(issue => stage + ' - ' + issue));
  if (errors.length) throw Error(market + '_EPP_DESKTOP_VISUAL_FAILURE ' + errors.join(', '));
}

module.exports = { findings, validateJourney };
