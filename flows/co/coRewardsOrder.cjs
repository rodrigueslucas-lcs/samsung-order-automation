const { expect } = require('@playwright/test');
const journal = require('../../utils/rewardsOrderAttempt.cjs');
const { createCausalOrderReadback } = require('../../utils/causalOrderReadback.cjs');
const { prepareRewardsPayment } = require('../smb/rewardsPayment.cjs');
const api = 'https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/co';
const cartPath = '/users/current/carts/current';

function checkCart(cart, sku) {
  const entries = cart.entries;
  if (entries?.length !== 1 || entries[0].product?.code !== sku || entries[0].quantity !== 1 ||
      !Number.isSafeInteger(cart.totalPrice?.value) || cart.totalPrice.value <= 1 ||
      cart.totalPrice.currencyIso !== 'COP') throw Error('CO_REWARDS_SINGLE_CART_REQUIRED');
}
function initialProof(mode, cart) {
  if (mode.code !== 'co-rewardsPaymentMode' || !Array.isArray(mode.params))
    throw Error('CO_REWARDS_DETAILS_REQUIRED');
  const param = name => {
    const matched = mode.params.filter(p => p.key === name);
    return matched.length === 1 ? Number(matched[0].value?.value) : NaN;
  };
  const balance = param('redeemPoints');
  if (param('minRewardAmount') !== 1 || param('exchangeRate') !== 1 ||
      !Number.isSafeInteger(balance) || balance <= 1 || !cart.code)
    throw Error('CO_REWARDS_BASELINE_MISMATCH');
  return {balance, remaining:cart.totalPrice.value};
}
function splitProof(data) {
  const balance = Number(data.redeemPoints);
  const remaining = Number(data.splitRemainingAmountInt);
  if (data.redeemPoints == null || data.splitRemainingAmountInt == null ||
      !Number.isSafeInteger(balance) || balance <= 0 || !Number.isSafeInteger(remaining) || remaining <= 0)
    throw Error('CO_REWARDS_SPLIT_UNPROVEN');
  return {balance, remaining};
}
function validateRemainder(proof, split, total) {
  if (!Number.isSafeInteger(total) || total <= 1 || total > proof.remainingBefore ||
      proof.balanceBefore - proof.balanceAfter !== 1 || proof.remainingBefore - proof.remainingAfter !== 1 ||
      split.balance !== proof.balanceAfter || split.remaining !== total - 1)
    throw Error('CO_REWARDS_QUOTE_RECONCILIATION_REQUIRED');
  return split.remaining;
}
function observeCheckout(page) {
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
      if (!suffix.startsWith('/users/current/')) throw Error('CO_READ_SCOPE_REQUIRED');
      await expect.poll(() => !!cartResponse, {timeout:30000}).toBe(true);
      const authorization = await cartResponse.request().headerValue('authorization');
      const response = await page.context().request.get(api + suffix, {
        headers:authorization ? {authorization} : {}, maxRedirects:0, timeout:30000,
      }).catch(() => { throw Error('CO_REWARDS_READ_UNAVAILABLE'); });
      if (!response.ok()) throw Error('CO_REWARDS_READ_REJECTED');
      return response.json();
    },
  };
}

async function completeCoRewards({page, observer, sku, payment, card, info}) {
  const { priorCode,record } = journal.coFollowup();
  const prepared = record ? null : await prepareRewardsPayment(page, 'CO');
  const { read } = observer;
  const reader = createCausalOrderReadback({market:'CO',site:'co'}, {read,sku});
  const baseline = await reader.beforeSubmit();
  const readCart = () => read(cartPath+'?fields=FULL');
  const cart = await readCart();
  checkCart(cart, sku);
  // Before redemption the split endpoint only advertises the maximum.
  const split = () => read(cartPath+'/rewards/getSplitPaymentRemainingAmount?lang=es_CO&curr=COP');
  const readSplit = async () => {
    let latest;
    await expect.poll(async () => {
      const data = await split();
      if (data.redeemPoints == null || data.splitRemainingAmountInt == null) return false;
      latest = splitProof(data);
      return true;
    },{timeout:30000}).toBe(true);
    return latest;
  };
  let attempt,proof,after;
  const redeemed = page.getByText(/Puntos canjeados/i).filter({visible:true});
  if (record) {
    await expect(redeemed).toHaveCount(1,{timeout:30000});
    after = await readSplit();
    proof = record.proof;
    validateRemainder(proof,after,cart.totalPrice.value);
    if (!cart.code || record.sku !== sku || record.cartCode !== cart.code) throw Error('CO_REWARDS_CART_CHANGED');
    attempt = journal.beginCoFollowup(page,{resume:proof});
  } else {
    const previous = await split();
    if (previous.splitRemainingAmountInt != null || previous.redeemPoints != null)
      throw Error('CO_REWARDS_PRIOR_SPLIT_RECONCILE');
    const mode = await read(cartPath+'/paymentmodes/co-rewardsPaymentMode/details?lang=es_CO&curr=COP');
    const before = initialProof(mode,cart);
    const active = page.locator('[data-activestepname="CHECKOUT_STEP_PAYMENT"] app-payment-mode-rewards')
      .filter({ has: page.locator('#rewards-input-field').filter({visible:true}) });
    await expect(active.locator('#rewards-input-field')).toHaveValue('1');
    const maximum = active.locator('mat-checkbox.useRewards input');
    if (await maximum.count()) await expect(maximum).not.toBeChecked();
    const action = active.getByRole('button', {name:prepared.action, exact:true});
    await expect(action).toBeEnabled();
    attempt = journal.beginCoFollowup(page,{before,sku,cartCode:cart.code});
    await action.click();
    await expect(redeemed).toHaveCount(1,{timeout:60000});
    after = await readSplit();
    proof = {balanceBefore:before.balance, balanceAfter:after.balance,
      remainingBefore:before.remaining, remainingAfter:after.remaining};
    attempt.redeemed(proof);
  }
  await info.attach('CO Rewards redemption', {body:JSON.stringify(proof),contentType:'application/json'});
  await payment.selectCreditCard();
  await payment.fillCardData(card);
  await payment.validateCreditCardReady(card);
  const current = await readCart();
  checkCart(current, sku);
  if (current.code !== cart.code || !cart.code) throw Error('CO_REWARDS_CART_CHANGED');
  // A native card promotion can reduce the quote. The same point must
  // still account for the entire difference between this total and the UI.
  const cardAmount = validateRemainder(proof,await readSplit(),current.totalPrice.value);
  const displayed = async () => {
    const label = await redeemed.innerText();
    const match = /Te queda\s*\$\s*([\d.]+)\s+por pagar/i.exec(label);
    return match ? Number(match[1].replaceAll('.','')) : null;
  };
  await expect.poll(displayed,{timeout:20000}).toBe(cardAmount);
  const finalCart = await readCart();
  checkCart(finalCart,sku);
  if(finalCart.code !== cart.code || validateRemainder(proof,await readSplit(),finalCart.totalPrice.value) !== cardAmount)
    throw Error('CO_REWARDS_CART_CHANGED');
  await info.attach('CO card amount after Rewards',{body:JSON.stringify({
    total:finalCart.totalPrice.value,cardAmount,points:1,currency:'COP',
  }),contentType:'application/json'});
  attempt.submitting();
  const result = await payment.placeOrderAndCapture({
    orderResponsePathPattern:/^\/tokocommercewebservices\/v2\/co\/users\/[^/]+\/orders\/[^/]+$/i,
  });
  const orderCode = result.orderCode;
  if (!/^CO\d{6}-\d{8}(?:_\d+)?$/.test(orderCode) || orderCode.split('_')[0] === priorCode)
    throw Error('CO_REWARDS_NEW_ORDER_REQUIRED');
  attempt.observe(orderCode);
  await expect(page).toHaveURL(/\/co\/orderConfirmation|\/co\/checkout\/order/i,{timeout:90000});
  await expect(page.getByText(orderCode.split('_')[0],{exact:false}).filter({visible:true}).first())
    .toBeVisible({timeout:60000});
  const created = await reader.afterSubmit(baseline,{confirmedOrderCode:orderCode});
  if (!created) throw Error('CO_REWARDS_ORDER_RECONCILIATION_REQUIRED_NO_RETRY');
  attempt.confirm(orderCode);
  return {orderCode,sku,quantity:1,cardAmount,...proof,rewardsSubmitted:true,paymentSubmitted:true,orderSubmitted:true};
}
module.exports = {validateRemainder,initialProof,checkCart,splitProof,observeCheckout,completeCoRewards};
