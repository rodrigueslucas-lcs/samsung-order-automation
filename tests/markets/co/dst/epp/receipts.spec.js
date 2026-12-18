import { test, expect } from '../../../../../utils/eppTestFixtures';
import config from '../../../../../config/markets/epp';
import { openEppStore } from '../../../../../flows/eppStorefront';
import { runEppPaymentPrerequisiteCase } from '../../../../../flows/eppPaymentPrerequisites';
import { validateMxEppConfirmation } from '../../../../../flows/eppMxCardPayment';
import receipt from '../../../../../flows/co/dstEppReceipt.cjs';
import evidence from '../../../../../reporting/evidence/evidenceContext';

test.use({ trace: 'off', screenshot: 'off', video: 'off', serviceWorkers: 'block' });
test.describe.configure({ retries: 0, timeout: 480000 });

async function verifyReceipt(page, info, id) {
  const cfg = config.getEppConfig('CO');
  receipt.requireCoReceipt(info, cfg, id);
  await test.step('Preserve any existing programme cart before starting checkout', async () => {
    await openEppStore(page, { ...cfg, entryUrl: cfg.pdpUrl });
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
  await runEppPaymentPrerequisiteCase(page, cfg, { kind: 'card' });
  const orderCode = receipt.confirmedCoReceipt(cfg, process.env.EPP_RUN_ID);
  await validateMxEppConfirmation(page, cfg, orderCode);
  const number = page.getByText(orderCode.split('_')[0], { exact: true }).filter({ visible: true }).first();
  await info.attach('CO EPP order number', { body: await number.screenshot(), contentType: 'image/png' });
  if (id === 'SAM-24957') {
    const name = /^(?:Revisar|Ver|Consultar) (?:mis |mi |el |los )?(?:pedidos?|[oó]rdenes|orden)$|^Review (?:the )?orders?$/i;
    const main = page.getByRole('main');
    const review = main.getByRole('button', { name }).or(main.getByRole('link', { name })).filter({ visible: true });
    await expect(review).toBeVisible({ timeout: 30000 });
    await expect(number).toBeVisible();
    await info.attach('CO EPP review order', { body: await review.screenshot(), contentType: 'image/png' });
  }
  evidence.recordBusinessEvidence(info, { market: 'CO', environment: 'S2', store: 'EPP', suite: 'DST',
    zephyrId: id, orderCode, createdInThisExecution: true, ...(id === 'SAM-24957' ? { reviewOrderVisible: true } : {}) });
}

test('SAM-24955 @dst @co @epp @p2 @registered @destructive - Order confirmation screen', async ({ page }, info) => {
  await verifyReceipt(page, info, 'SAM-24955');
});

test('SAM-24957 @dst @co @epp @p2 @registered @destructive - Review the Order button on order confirmation screen', async ({ page }, info) => {
  await verifyReceipt(page, info, 'SAM-24957');
});
