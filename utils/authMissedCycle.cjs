const { availableAuthMarkets } = require('./authJenkinsActivity.cjs');

// IgnoreNew drops the next tick when one interactive login runs long.
// Revisit only markets that finished early, or were busy at the first check.
async function missedMarkets({ markets, started, now, completed, busy, activity, env }) {
  const end = now();
  if (end - started < 15 * 60000) return [];
  // Allow three minutes for the initial browser checks and publication.
  const cutoff = end - 12 * 60000;
  const due = markets.filter(m => busy.has(m) || completed.get(m) <= cutoff);
  if (!due.length) return [];
  const current = await activity(env, { markets: due.map(m => m.toLowerCase()) });
  return availableAuthMarkets(due, current);
}

function replaceMarkets(previous, next, markets) {
  return previous.filter(row => !markets.includes(row.market)).concat(next);
}

module.exports = { missedMarkets, replaceMarkets };
