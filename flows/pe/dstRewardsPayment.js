import { expect, test } from '@playwright/test';
import pe from '../../config/markets/pe';
import contract from '../../utils/peDstRewardsPayment.cjs';
import resumeProof from '../../utils/peRewardsResume.cjs';
import attempts from '../../utils/peCardOrderAttempt.cjs';
import holds from '../../utils/qstSubmissionHold.cjs';
import causal from '../../utils/causalOrderReadback.cjs';
import { testData } from '../../utils/testData';
import evidence from '../../reporting/evidence/evidenceContext';
import MarketPaymentPage from '../../pages/MarketPaymentPage';
import OrderConfirmationPage from '../../pages/OrderConfirmationPage';
import { verifyExistingPeIdentity } from './existingIdentity';
import { reachPeRegisteredPayment } from './storefrontCheckout';
import rewards from '../smb/rewardsPayment.cjs';
import readback from '../smb/rewardsReadback.cjs';

export async function runPeRewardsPayment(page, info) {
  const config = pe.getPeQstConfig();
  contract.assertScope(config, info);
  const { id, points } = contract;
  const hold = holds.submissionHold('PE', 'S2', id);
  hold.assertClear();
  attempts.assertAvailable(config, { id });
  await verifyExistingPeIdentity(page, config);
  await page.keyboard.press('Escape');
  const observer = readback.observeCheckout(page, 'PE');
  const { read } = observer;
  const path = '/users/current/carts/current';
  const cart = () => read(path + '?fields=FULL');
  const split = () => read(path + '/rewards/getSplitPaymentRemainingAmount?lang=es_PE&curr=PEN');
  try {
    const resume = process.env.PE_REWARDS_RESUME_RUN
      ? resumeProof.recovery(config, process.env.PE_REWARDS_RESUME_RUN) : null;
    let before;
    if (resume) {
      before = resume.before;
      await test.step('Verify the original PE checkout and redeemed balance without another redemption', async () => {
        await page.goto(new URL('checkout/one?step=CHECKOUT_STEP_PAYMENT', config.baseUrl).href,
          { waitUntil: 'domcontentloaded' });
        await expect(rewards.redemptionReceipt(page, 'PE')).toHaveCount(1, { timeout: 30000 });
        resume.verify(await cart(), await split());
      });
    } else {
      const addedAt = process.env.PE_REWARDS_CART_ADDED_AT;
      let selected;
      if (addedAt && !process.env.LOCAL_SAM_ORDER_RUN) throw Error('PE_REWARDS_EXPLICIT_NEW_ORDER_REQUIRED');
      await reachPeRegisteredPayment(page, config, {
        expectedPaymentMode: /Tarjeta de Crédito \/ Débito/i,
        verifyExistingCart: addedAt && (async () => {
          await page.goto(config.cartUrl.href, { waitUntil: 'domcontentloaded' });
          selected = contract.verifyExistingCart(await cart(), config.sku, addedAt, await split());
        }),
        requireEmptyCart: async () => {
          await page.goto(config.cartUrl.href, { waitUntil: 'domcontentloaded' });
          contract.requireEmpty(await cart());
        },
      });
      const prepared = await rewards.prepareRewardsPayment(page, 'PE');
      const details = await read(path + '/paymentmodes/pe-rewardsPaymentMode/details?lang=es_PE&curr=PEN');
      const current = await cart();
      const initialSplit = await split();
      if (addedAt) {
        if (!selected) throw Error('PE_REWARDS_CART_NOT_VERIFIED');
        contract.verifyExistingCart(current, config.sku, addedAt, initialSplit, selected);
      }
      before = contract.beforeRedemption(current, config.sku, details, initialSplit);
      const active = rewards.activeRewardsForm(page, 'PE');
      const submit = active.getByRole('button', { name: prepared.action, exact: true });
      await test.step('Redeem exactly the native PE minimum and prove the remaining PEN amount', async () => {
        await expect(submit).toBeEnabled();
        await expect(active.locator('#rewards-input-field')).toHaveValue(String(points));
        const maximum = active.locator('mat-checkbox.useRewards input');
        if (await maximum.count()) await expect(maximum).not.toBeChecked();
        // Start the persistent hold before the first financial action, including
        // redemption. Any ambiguous result requires reconciliation before replay.
        hold.begin();
        await submit.click();
        await expect(rewards.redemptionReceipt(page, 'PE')).toHaveCount(1, { timeout: 60000 });
        await expect.poll(async () => {
          const state = await split();
          if (state?.redeemPoints == null || state.splitRemainingAmountInt == null) return false;
          contract.verifySplit(before, await cart(), state);
          return true;
        }, { timeout: 30000 }).toBe(true);
      });
    }
    const payment = new MarketPaymentPage(page, { market: 'PE', requirePeNativeCard: true });
    await payment.selectCreditCard();
    await payment.fillCardData(testData.card);
    await payment.validateCreditCardReady(testData.card);
    const mode = payment.selectedPeCreditMode;
    if (!['pe-mercadoCC', 'pe-UPPMercadoCC'].includes(mode)) throw Error('PE_NATIVE_CREDIT_MODE_UNPROVEN');
    const reader = causal.createCausalOrderReadback({ market: 'PE', site: 'pe' }, {
      sku: config.sku, expectedTotal: before.remaining / 100,
      read: async suffix => {
        const data = await read(suffix);
        return suffix.startsWith('/users/current/orders/') ? contract.verifyDebit(data, before) : data;
      },
    });
    const baseline = await reader.beforeSubmit();
    const cardAmount = resume ? resume.verify(await cart(), await split())
      : contract.verifySplit(before, await cart(), await split());
    const journal = resume ? resume.begin(page) : attempts.begin(page, config, { id });
    const result = await test.step('Submit the verified remainder once with the approved S2 card', () =>
      payment.placeOrderAndCapture({
        peUpp: mode === 'pe-UPPMercadoCC',
        submitResponsePathPattern: new RegExp('^/tokocommercewebservices/v2/pe/users/[^/]+/carts/[^/]+/paymentmodes/' + mode + '/submitOrder$', 'i'),
        orderResponsePathPattern: /^\/tokocommercewebservices\/v2\/pe\/users\/[^/]+\/orders(?:\/|$)/i,
      }));
    journal.candidate(result.orderCode);
    const visible = await new OrderConfirmationPage(page).validateOrderCreated();
    expect(visible).toContain(result.orderCode.split('_')[0].replace(/^PE/, ''));
    const order = await reader.afterSubmit(baseline);
    if (!order || order.orderCode.split('_')[0] !== result.orderCode.split('_')[0]) {
      throw Error('PE_REWARDS_NEW_ORDER_UNPROVEN_NO_RETRY');
    }
    journal.observe(order.orderCode);
    journal.confirm(order.orderCode);
    if (!resume) hold.confirmed(order.orderCode);
    evidence.recordBusinessEvidence(info, { market: 'PE', suite: 'DST', store: 'BASE_STORE', zephyrId: id,
      sku: config.sku, orderCode: order.orderCode, points, cardAmount, currency: 'PEN', confirmationValidated: true });
  } finally {
    observer.stop();
  }
}
