const { expect } = require('@playwright/test');
const journal = require('../../utils/rewardsOrderAttempt.cjs');
const { prepareRewardsPayment } = require('../smb/rewardsPayment.cjs');
const { createRewardsReader, confirmRewardsOrder } = require('../smb/rewardsReadback.cjs');
const causal = require('./causalOrderReadback.cjs');
const cartPath = '/users/current/carts/current';

function verifyCart(cart, sku, originalCode) {
  if (!cart.code || (originalCode && originalCode !== cart.code) || !sku ||
      cart.entries?.length !== 1 || cart.entries[0].product?.code !== sku ||
      cart.entries[0].quantity !== 1 || cart.entries[0].giveAway ||
      cart.totalPrice?.currencyIso !== 'CLP' || !Number.isSafeInteger(cart.totalPrice.value) ||
      cart.totalPrice.value <= 50) throw Error('CL_REWARDS_SINGLE_CART_REQUIRED');
  return cart.totalPrice.value;
}

function initialProof(mode, total) {
  if (mode.code !== 'cl-rewardsPaymentMode' || !Array.isArray(mode.params))
    throw Error('CL_REWARDS_MODE_REQUIRED');
  const param = key => {
    const values = mode.params.filter(p => p.key === key);
    return values.length === 1 ? Number(values[0].value?.value) : NaN;
  };
  const balance = param('redeemPoints');
  if (param('minRewardAmount') !== 50 || param('exchangeRate') !== 1 ||
      !Number.isSafeInteger(balance) || balance <= 50)
    throw Error('CL_REWARDS_MINIMUM_UNPROVEN');
  return {balance, remaining:total};
}

function verifySplit(before, split, total) {
  const balanceAfter = Number(split.redeemPoints);
  const remainingAfter = Number(split.splitRemainingAmountInt);
  if (![balanceAfter, remainingAfter, total].every(v => Number.isSafeInteger(v) && v > 0) ||
      before.balance - balanceAfter !== 50 || total > before.remaining ||
      total - remainingAfter !== 50) throw Error('CL_REWARDS_SPLIT_UNPROVEN');
  return {balanceBefore:before.balance, balanceAfter, remainingBefore:total, remainingAfter};
}

// CL cart.totalPrice is already net after redemption. Compare both the native
// split and the cart with the original gross quote, without subtracting twice.
function verifyCardQuote(before, proof, cart, split, sku, code) {
  const net = verifyCart(cart, sku, code);
  const current = verifySplit(before, split, before.remaining);
  if (!Object.keys(current).every(key => current[key] === proof[key]) ||
      net !== current.remainingAfter || !/^\$\s*50$/.test(cart.rewardAmount))
    throw Error('CL_REWARDS_QUOTE_CHANGED');
  return net;
}

async function completeClRewards({page, observer, sku, payment, card, info}) {
  const { priorCode, record } = journal.clFollowup();
  const { read } = observer;
  const readCart = () => read(cartPath + '?fields=FULL');
  const split = () => read(cartPath + '/rewards/getSplitPaymentRemainingAmount?lang=es_CL&curr=CLP');
  let attempt, before, proof, cart;
  if (record) {
    ({before, proof} = record);
    await expect(page.getByText(/Puntos canjeados/i).filter({visible:true}).first()).toBeVisible({timeout:30000});
    // The payment step appears before the native Rewards quote has loaded.
    // Only poll GETs. Reuse the original redemption when all amounts agree.
    await expect.poll(async () => {
      const previous = await split();
      cart = await readCart();
      return {remaining:Number(previous.splitRemainingAmountInt), balance:Number(previous.redeemPoints),
        net:verifyCart(cart, sku, record.cartCode)};
    }, {timeout:30000,message:'CL_REWARDS_RESTORE_QUOTE'}).toEqual({
      remaining:proof.remainingAfter,balance:proof.balanceAfter,net:proof.remainingAfter,
    });
    verifyCardQuote(before, proof, cart, await split(), sku, record.cartCode);
    attempt = journal.beginClFollowup(page, {before, sku, cartCode:cart.code});
  } else {
    const prepared = await prepareRewardsPayment(page, 'CL');
    cart = await readCart();
    const total = verifyCart(cart, sku);
    const previous = await split();
    if (previous.splitRemainingAmountInt != null || previous.redeemPoints != null)
      throw Error('CL_REWARDS_PRIOR_SPLIT_RECONCILE');
    before = initialProof(await read(cartPath + '/paymentmodes/cl-rewardsPaymentMode/details?lang=es_CL&curr=CLP'), total);
    const active = page.locator('[data-activestepname="CHECKOUT_STEP_PAYMENT"] app-payment-mode-rewards')
      .filter({has:page.locator('#rewards-input-field').filter({visible:true})});
    const action = active.getByRole('button', {name:prepared.action, exact:true});
    await expect(action).toBeEnabled();
    await expect(active.locator('#rewards-input-field')).toHaveValue(/^\s*\$?\s*50\s*$/);
    const maximum = active.locator('mat-checkbox.useRewards input');
    if (await maximum.count()) await expect(maximum).not.toBeChecked();
    attempt = journal.beginClFollowup(page, {before, sku, cartCode:cart.code});
    await action.click();
    await expect.poll(async () => {
      const data = await split();
      if (data.redeemPoints == null || data.splitRemainingAmountInt == null) return false;
      proof = verifySplit(before, data, total);
      return true;
    }, {timeout:30000, message:'Verify exact CL Rewards redemption and remaining CLP'}).toBe(true);
    attempt.redeemed(proof);
  }
  await info.attach('CL Rewards redemption', {body:JSON.stringify(proof),contentType:'application/json'});
  await payment.selectCreditCard();
  await payment.fillCardData(card);
  await payment.validateCreditCardReady(card);
  const quote = async () => verifyCardQuote(before, proof, await readCart(), await split(), sku, cart.code);
  const cardAmount = await quote();
  // The reconciled CL order total is the card remainder after redemption.
  const reader = createRewardsReader({market:'CL',read,sku,cardAmount});
  const baseline = await reader.beforeSubmit();
  if (await quote() !== cardAmount)
    throw Error('CL_REWARDS_QUOTE_CHANGED');
  await info.attach('CL card amount after Rewards', {body:JSON.stringify({sku,cardAmount,currency:'CLP'}),contentType:'application/json'});
  attempt.submitting();
  let observed, capture;
  try {
    const result = await payment.placeOrderAndCapture({
      orderResponsePathPattern:/^\/tokocommercewebservices\/v2\/cl\/users\/[^/]+\/orders\/[^/]+$/i,
    });
    observed = result.orderCode;
    capture = result.outcome;
    if (!observed) throw Error('CL_REWARDS_ORDER_ID_REQUIRED');
  } catch (error) {
    capture = causal.captureFailureReason(error);
    if (!capture) throw error;
  }
  const code = await confirmRewardsOrder({market:'CL', reader, baseline, observed, priorCode});
  attempt.observe(code);
  if (!observed) {
    await causal.showClReceipt(page, code);
    await info.attach('CL Rewards native receipt', {body:await page.screenshot(),contentType:'image/png'});
  }
  attempt.confirm(code);
  await info.attach('CL Rewards order readback', {body:JSON.stringify({orderCode:code,capture,cardAmount,sku}),contentType:'application/json'});
  return {orderCode:code, sku, quantity:1, cardAmount, ...proof, rewardsSubmitted:true, paymentSubmitted:true, orderSubmitted:true};
}
module.exports = { verifyCart, initialProof, verifySplit, verifyCardQuote, completeClRewards };
