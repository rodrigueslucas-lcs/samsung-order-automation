const { expect } = require('@playwright/test');
const cartPath = '/users/current/carts/current';
function observeCheckout(page, market) {
  if (!['CL', 'CO', 'PE'].includes(market)) throw Error('REWARDS_READ_SCOPE_REQUIRED');
  const api = 'https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/' + market.toLowerCase();
  let cartResponse;
  const observe = response => {
    if (response.request().method() !== 'GET' || !response.ok()) return;
    const url = new URL(response.url());
    const path = url.origin + url.pathname;
    if (path === api + cartPath) cartResponse = response;
  };
  page.on('response', observe);
  return {
    stop: () => page.off('response', observe),
    async read(suffix) {
      if (!suffix.startsWith('/users/current/') || !new URL(api + suffix).pathname.startsWith('/tokocommercewebservices/v2/' + market.toLowerCase() + '/users/current/')) throw Error(market + '_READ_SCOPE_REQUIRED');
      await expect.poll(() => !!cartResponse, {timeout:30000}).toBe(true);
      const authorization = await cartResponse.request().headerValue('authorization');
      const response = await page.context().request.get(api + suffix, {
        headers:authorization ? {authorization} : {}, maxRedirects:0, timeout:30000,
      }).catch(() => { throw Error(market + '_REWARDS_READ_UNAVAILABLE'); });
      if (!response.ok()) throw Error(market + '_REWARDS_READ_REJECTED');
      return response.json();
    },
  };
}

function matchReceipt(market, observed, full) {
  if (!['CL','CO'].includes(market) || typeof full !== 'string' ||
      !new RegExp('^'+market+'[0-9]{6}-[0-9]{8}(?:_[0-9]+)?$').test(full))
    return false;
  return observed === full || (market === 'CL' && observed === full.split('_')[0]);
}

function receiptRoute(market, url) {
  const path = /^\/(cl|co)\/(orderConfirmation|checkout\/order)(?:;orderCode=([^/;]+))?\/?$/i.exec(url.pathname);
  if (url.origin !== 'https://stg2.shop.samsung.com' || path?.[1].toUpperCase() !== market ||
      (market === 'CL' && path[2].toLowerCase() !== 'orderconfirmation')) return null;
  const ids = url.searchParams.getAll('orderCode');
  if (path[3]) ids.push(path[3]);
  return ids;
}

// A code in a response can arrive before the storefront confirms the payment.
// Observe the original page only. Never open a receipt using a candidate ID.
async function confirmRewardsOrder({page, market, observed, priorCode}) {
  const mismatch = () => Error(market+'_REWARDS_ORDER_ID_MISMATCH_NO_RETRY');
  if (!matchReceipt(market, observed, observed) || !matchReceipt(market, priorCode, priorCode) ||
      observed.split('_')[0] === priorCode.split('_')[0]) throw mismatch();
  await page.waitForURL(url => receiptRoute(market, url) !== null, {timeout:90000});
  const publicCode = observed.split('_')[0];
  const orderPattern = /\b[A-Z]{2}\d{6}-\d{8}(?:_\d+)?\b/;
  const visible = page.getByText(orderPattern).filter({visible:true});
  await visible.filter({hasText:new RegExp('\\b'+publicCode+'(?:_\\d+)?\\b')})
    .first().waitFor({state:'visible', timeout:60000});
  const codes = (await visible.allInnerTexts()).join(' ').match(new RegExp(orderPattern, 'g'));
  const ids = receiptRoute(market, new URL(page.url()));
  if (!ids || ids.length > 1) throw mismatch();
  const full = ids[0] ?? observed;
  if (!matchReceipt(market, observed, full)) throw mismatch();
  // The public label can omit the suffix, but never replace it.
  if (!codes?.length || codes.some(code => code !== full && code !== publicCode)) throw mismatch();
  return full;
}

module.exports = { observeCheckout, matchReceipt, confirmRewardsOrder };
