const cases = {
  MX: ['SAM-25019', 'pymesmx'],
  PE: ['SAM-25111', 'pe_membership_vip'],
  CO: ['SAM-24928', 'co_epp_agre'],
  CL: ['SAM-24838', 'alianzas'],
};

function assertHistoryScope(config, info, value) {
  const { market, rootUrl, program } = config;
  const [id, site] = cases[market] || [];
  const root = 'https://stg2.shop.samsung.com/' + market.toLowerCase() + '/multistore/' + site + '/' + site + '/';
  if (!id || !info.title.startsWith(id + ' ') || config.environment !== 'S2' ||
      config.authSlot !== 'primary' || program !== site || (config.apiSite && config.apiSite !== site) ||
      rootUrl.href !== root || !new URL(value, root).href.startsWith(root)) {
    throw Error('DST_EPP_HISTORY_PROGRAMME_REQUIRED');
  }
}

function historyProof(market, previous, current, visible) {
  if (!Object.hasOwn(cases, market)) return false;
  const valid = code => typeof code === 'string' && new RegExp('^' + market + '\\d{6}-\\d{8}(?:_\\d+)?$').test(code);
  const publicId = code => code.split('_')[0];
  const same = (a, b) => a === b || (publicId(a) === publicId(b) && (!a.includes('_') || !b.includes('_')));
  if (!valid(current) || !Array.isArray(previous) || !Array.isArray(visible) ||
      !previous.every(valid) || !visible.every(valid) ||
      previous.some(code => publicId(code) === publicId(current))) return false;
  return visible.some(code => same(code, current)) &&
    previous.some(before => visible.some(code => same(before, code)));
}

module.exports = { assertHistoryScope, historyProof };
