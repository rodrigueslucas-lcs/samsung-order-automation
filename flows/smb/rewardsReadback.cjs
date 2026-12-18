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

// CO returns the gross amount with tax and a separate points debit. CL
// reports the residual amount. Normalize only inside the Rewards journey.
function rewardsOrder(order, market, cardAmount) {
  if (!['CL','CO'].includes(market) || !Number.isSafeInteger(cardAmount) || cardAmount <= 0)
    throw Error('REWARDS_ORDER_SCOPE_REQUIRED');
  const currency = market === 'CO' ? 'COP' : 'CLP';
  const amount = market === 'CO' ? 1 : 50;
  const gross = order.totalPriceWithTax;
  const net = order.totalPrice;
  const burned = order.burnedRewardPoints;
  // CL can return a 601 and still create a temporary order. Require the
  // order itself to prove the debit, independently of the checkout split.
  if ((market === 'CL' || burned != null) && Number(burned) !== amount)
    throw Error('REWARDS_ORDER_DEBIT_MISMATCH');
  if (net != null) {
    if (net.value !== cardAmount || net.currencyIso !== currency)
      throw Error('REWARDS_ORDER_TOTAL_MISMATCH');
    return order;
  }
  if (market !== 'CO' || Number(burned) !== 1 || gross?.currencyIso !== 'COP' ||
      gross.value !== cardAmount + 1) throw Error('REWARDS_ORDER_GROSS_MISMATCH');
  return {...order, totalPrice:{currencyIso:currency, value:gross.value - 1}};
}

function createRewardsReader({market, read, sku, cardAmount}) {
  const { createCausalOrderReadback } = require('../../utils/causalOrderReadback.cjs');
  return createCausalOrderReadback({market,site:market.toLowerCase()}, {
    sku, expectedTotal:cardAmount,
    read:async path => {
      const data = await read(path);
      if (!path.startsWith('/users/current/orders/')) return data;
      return rewardsOrder(data,market,cardAmount);
    },
  });
}

function matchReceipt(market, observed, full) {
  if (!['CL','CO'].includes(market) || !new RegExp('^'+market+'[0-9]{6}-[0-9]{8}(?:_[0-9]+)?$').test(full))
    return false;
  return observed === full || (market === 'CL' && observed === full.split('_')[0]);
}

// Only a unique new order after the recorded baseline can establish success.
// Poll GETs only, never retry a payment or infer success from a cart code.
async function confirmRewardsOrder({market, reader, baseline, observed, priorCode}) {
  let created;
  await expect.poll(async () => {
    created = await reader.afterSubmit(baseline);
    return Boolean(created);
  }, {timeout:45000, intervals:[1000,2000,5000], message:market+'_REWARDS_ORDER_RECONCILIATION_REQUIRED_NO_RETRY'}).toBe(true);
  const code = created.orderCode;
  if (!matchReceipt(market,observed ?? code,code) ||
      code.split('_')[0] === priorCode.split('_')[0] ||
      [...baseline].some(id=>typeof id==='string' && id.split('_')[0]===code.split('_')[0]))
    throw Error(market+'_REWARDS_ORDER_ID_MISMATCH_NO_RETRY');
  return code;
}

module.exports = { observeCheckout, rewardsOrder, createRewardsReader, matchReceipt, confirmRewardsOrder };
