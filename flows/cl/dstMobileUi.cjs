// SAM-24834 permits any product. Keep the documented S23 Ultra overflow
// reproducible via an explicit SKU, even when it matches the market default.
function mobileUiProduct(config, env = process.env) {
  if (config.market !== 'CL' || config.environment !== 'S2' ||
      env.CL_QST_SKU || env.CL_QST_PDP_URL ||
      config.sku !== 'SM-S918BZKILTL' ||
      config.pdpUrl.href !== 'https://stg2.shop.samsung.com/cl/p/SM-S918BZKILTL') {
    return config;
  }
  const sku = 'SM-S938BZKKLTL';
  return { ...config, sku, pdpUrl: new URL('/cl/p/' + sku, config.baseUrl) };
}

module.exports = { mobileUiProduct };
