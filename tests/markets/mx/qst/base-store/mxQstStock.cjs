// MX #36: the default Flip6 was sold out. Keep the change scoped to the
// affected Base Store cases, with explicit operator fixtures taking precedence.
const affected = new Set([
  '24986', '24988', '24989', '24990', '24991', '24992', '24993', '24994',
  '24995', '24999', '25000', '25001', '25002', '25005', '25010', '25016',
]);

function withMxQstStock(config, title, env = process.env) {
  const id = /^SAM-(\d+)\b/.exec(title)?.[1];
  if (id === '24981' && config.country === 'MX' && config.environment === 'S2' &&
      !env.MX_QST_SKU && !env.MX_SMOKE_SKU && !env.MX_SMOKE_PDP_URL) {
    const care = require('../../../../../utils/mxPdpCare.cjs');
    return { ...config, sku: care.sku, pdpUrl: new URL(care.pdp) };
  }
  if (!affected.has(id) || config.environment !== 'S2' || config.country !== 'MX' ||
      config.baseUrl.href !== 'https://stg2.shop.samsung.com/mx/' ||
      config.sku !== 'SM-F741BAKJLTM' || env.MX_QST_SKU || env.MX_SMOKE_SKU || env.MX_SMOKE_PDP_URL) return config;
  // Pay in Cash has a 10,001 MXN ceiling. Use the observed S25+ fixture.
  // #38 Track Order only needs a guest order. Use the same verified next-day
  // fixture instead of the Fold6 whose standard option resets during checkout.
  const sku = id === '25005' || id === '25010' ? 'SM-S936BDBMLTM' : 'SM-F956BDBMLTM';
  return { ...config, sku, pdpUrl: new URL('/mx/p/' + sku, config.baseUrl) };
}

module.exports = { withMxQstStock };
