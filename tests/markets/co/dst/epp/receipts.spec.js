import { isFollowup } from '../../../../../utils/dstEppReceipt.cjs';
import { verifyEppFollowup } from '../../../../../flows/smb/dstEppFollowup';
import { verifyEppOrderProcess } from '../../../../../flows/smb/dstEppOrderProcess';
import { test, expect } from '../../../../../utils/eppTestFixtures';
import config from '../../../../../config/markets/epp';
import { openEppStore } from '../../../../../flows/eppStorefront';
import { readPreviousEppOrders, verifyEppOrderHistory } from '../../../../../flows/smb/dstEppHistory';
import server from '../../../../../utils/eppServerProof.cjs';
import sessions from '../../../../../utils/eppSession.cjs';
import { runEppPaymentPrerequisiteCase } from '../../../../../flows/eppPaymentPrerequisites';
import { validateMxEppConfirmation } from '../../../../../flows/eppMxCardPayment';
import receipt from '../../../../../flows/co/dstEppReceipt.cjs';
import debit from '../../../../../utils/coDebit.cjs';
import { watchCoHomeDelivery } from '../../../../../flows/co/dstEppDelivery';
import { watchCoPickup } from '../../../../../flows/co/dstEppPickup';
import evidence from '../../../../../reporting/evidence/evidenceContext';

test.use({ trace: 'off', screenshot: 'off', video: 'off', serviceWorkers: 'block' });
test.describe.configure({ retries: 0, timeout: 480000 });

async function verifyReceipt(page, info, id, beforePayment) {
  if (isFollowup(id) && typeof beforePayment !== 'function') throw Error('EPP_CHECKOUT_CONTACT_CHECK_REQUIRED');
  const started = Date.now();
  const cfg = config.getEppConfig('CO');
  receipt.requireCoReceipt(info, cfg, id);
  if (id === 'SAM-24954') debit.loadDebitFixture(); // fail before Add if the dedicated QA fixture is missing
  let previous;
  await test.step('Preserve any existing programme cart before starting checkout', async () => {
    const proof = server.watchEppServerProof(page.context(), cfg, { expectedEmail: sessions.getPrimaryEppCredentials(cfg).email });
    try {
      await openEppStore(page, { ...cfg, entryUrl: cfg.pdpUrl }, { identityProof: proof });
      await proof.settle();
      if (!proof.accepted()) throw Error('BLOCKED: CO_EPP_PRIMARY_ACCOUNT_REQUIRED');
    } finally {
      proof.stop();
    }
    if (id === 'SAM-24928') previous = await readPreviousEppOrders(page, cfg, info);
    const [response] = await Promise.all([
      page.waitForResponse(r => {
        const url = new URL(r.url());
        return r.request().method() === 'GET' && url.origin === 'https://s2-smb-api-cdn.ecom-stg.samsung.com' &&
          url.pathname === '/tokocommercewebservices/v2/co_epp_agre/users/current/carts/current';
      }, { timeout: 60000 }),
      page.goto(cfg.cartUrl.href, { waitUntil: 'domcontentloaded', timeout: 60000 }),
    ]);
    receipt.assertEmptyCart(response.ok() ? await response.json() : null);
  });
  const coDeliveryProof = id === 'SAM-24948' ? watchCoHomeDelivery(page, cfg, info)
    : id === 'SAM-24949' ? watchCoPickup(page, cfg, info) : undefined;
  try {
    await runEppPaymentPrerequisiteCase(page, cfg, { kind: 'card', beforePayment, coDeliveryProof });
    coDeliveryProof?.assertComplete();
  } finally {
    coDeliveryProof?.stop();
  }
  const orderCode = id === 'SAM-24954'
    ? receipt.confirmedDebitReceipt(cfg, info, process.env.EPP_RUN_ID, started)
    : receipt.confirmedCoReceipt(cfg, process.env.EPP_RUN_ID);
  await validateMxEppConfirmation(page, cfg, orderCode);
  const number = page.getByText(orderCode.split('_')[0], { exact: true }).filter({ visible: true }).first();
  await info.attach('CO EPP order number', { body: await number.screenshot(), contentType: 'image/png' });
  if (id === 'SAM-24928') {
    await verifyEppOrderHistory(page, cfg, info, previous, orderCode);
  }
  if (id === 'SAM-24957') {
    const name = /^(?:Revisar|Ver|Consultar) (?:mis |mi |el |los )?(?:pedidos?|[oó]rdenes|orden)$|^Review (?:the )?orders?$/i;
    const main = page.getByRole('main');
    const review = main.getByRole('button', { name }).or(main.getByRole('link', { name })).filter({ visible: true });
    await expect(review).toBeVisible({ timeout: 30000 });
    await expect(number).toBeVisible();
    await info.attach('CO EPP review order', { body: await review.screenshot(), contentType: 'image/png' });
  }
  evidence.recordBusinessEvidence(info, { market: 'CO', environment: 'S2', store: 'EPP', suite: 'DST',
    zephyrId: id, orderCode, createdInThisExecution: true, ...(id === 'SAM-24957' ? { reviewOrderVisible: true } : {}),
    ...(id === 'SAM-24954' ? { paymentType: 'debit_card' } : {}),
    ...(id === 'SAM-24949' ? { storePickup: true, collapsedPickupValidated: true } : {}) });
}

test('SAM-24928 @dst @co @epp @p2 @registered @destructive - My Orders page', async ({ page }, info) => {
  test.setTimeout(720000);
  await verifyReceipt(page, info, 'SAM-24928');
});

test('SAM-24948 @dst @co @epp @p2 @registered @destructive - Validate home delivery', async ({ page }, info) => {
  await verifyReceipt(page, info, 'SAM-24948');
});

test('SAM-24949 @dst @co @epp @p2 @registered @destructive - Validate store pick up delivery option is available on checkout page', async ({ page }, info) => {
  await verifyReceipt(page, info, 'SAM-24949');
});

test('SAM-24954 @dst @co @epp @p2 @registered @destructive - Payment using Debit card', async ({ page }, info) => {
  await verifyReceipt(page, info, 'SAM-24954');
});

test('SAM-24955 @dst @co @epp @p2 @registered @destructive - Order confirmation screen', async ({ page }, info) => {
  await verifyReceipt(page, info, 'SAM-24955');
});

test('SAM-24957 @dst @co @epp @p2 @registered @destructive - Review the Order button on order confirmation screen', async ({ page }, info) => {
  await verifyReceipt(page, info, 'SAM-24957');
});

test('SAM-24959 @dst @co @epp @p2 @registered @destructive @backoffice - Order Process', async ({ browser, page }, info) => {
  await verifyEppOrderProcess(browser, page, info, 'CO', 'SAM-24959', verifyReceipt);
});

test('SAM-24956 @dst @co @epp @p2 @registered @destructive - Order confirmation email', async ({ page }, info) => {
  test.setTimeout(840000);
  await verifyEppFollowup(page, info, 'CO', 'SAM-24956', verifyReceipt);
});

test('SAM-24958 @dst @co @epp @p2 @registered @destructive - Track Order', async ({ page }, info) => {
  test.setTimeout(840000);
  await verifyEppFollowup(page, info, 'CO', 'SAM-24958', verifyReceipt);
});
