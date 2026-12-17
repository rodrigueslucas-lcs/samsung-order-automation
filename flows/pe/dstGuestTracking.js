import { expect, test } from '@playwright/test';
import GuestOrderTrackingPage from '../../pages/GuestOrderTrackingPage';
import MailinatorPage from '../../pages/MailinatorPage';
import evidence from '../../reporting/evidence/evidenceContext';
import { prepareReceiptInbox } from '../smb/dstOrderEmail';
import policy from './dstTrackGuard.cjs';

// Only consider Samsung verification rows in the newly allocated test inbox.
// Never open old message bodies to build a baseline.
class TrackingInbox extends MailinatorPage {
  async verifyIdentity() {
    policy.checkInbox(this.inbox, await this.inboxField.inputValue(), new URL(this.page.url()).origin);
  }
  async inboxRows() {
    await this.verifyIdentity();
    return (await super.inboxRows()).filter({ hasText: /Customer Services Team|customerservice@shopmail\.samsung\.com/i });
  }
}

async function openTracking(page) {
  const url = 'https://stg2.shop.samsung.com/pe/mypage/orders';
  await page.goto(url, { waitUntil:'domcontentloaded', timeout:60000 });
  await expect(page).toHaveURL(url);
  const form = new GuestOrderTrackingPage(page, { market:'pe', environment:'S2' });
  await form.validateGuestTrackingForm();
  await expect(form.sendCodeButton).toBeVisible();
  for (const field of [form.orderNumber, form.email, form.verificationCode]) await expect(field).toHaveValue('');
  return form;
}

export async function preparePeTracking(page, config, info, emailOnly = false) {
  const context = page.context();
  const guard = policy.singleSubmit();
  await context.route(/\/(?:submitOrder|placeOrder|orders)(?:[/?]|$)/i, guard.route);
  if (emailOnly) {
    const box = await prepareReceiptInbox(page, 'PE');
    return {
      inbox:box.email.split('@')[0], arm:guard.arm,
      async verify(orderCode) {
        guard.assertSent();
        await test.step('Match the new Samsung confirmation email to the exact guest order', async () => {
          const proof = await box.verify(orderCode.split('_')[0], info);
          evidence.recordBusinessEvidence(info, { suite:'DST', zephyrId:'SAM-25100', market:'PE',
            store:'BASE_STORE', orderCode, ...proof });
        });
      },
    };
  }
  const inbox = policy.newInbox();
  const mailPage = await context.newPage();
  const mail = new TrackingInbox(mailPage, inbox);
  await test.step('Verify an empty test mailbox before checkout', async () => {
    const probe = await context.newPage();
    try { await openTracking(probe); } finally { await probe.close(); }
    try {
      await mail.openInbox();
      await mail.refreshInbox();
      await mail.verifyIdentity();
      const headerOnly = await mailPage.getByRole('row').evaluateAll(rows =>
        rows.length === 1 && /^From\s+Subject\s+Received$/i.test(rows[0].innerText.trim()));
      if (!headerOnly || await mailPage.locator('tbody tr[data-id]').count()) throw Error('Inbox not empty');
    } catch { throw Error('BLOCKED: PE tracking needs a verified empty test inbox. No checkout attempted.'); }
    await page.bringToFront();
  });

  async function verify(orderCode) {
    guard.assertSent();
    const order = orderCode.split('_')[0];
    if (!/^PE\d{6}-\d{8}$/.test(order)) throw Error('Invalid PE tracking order identity.');
    const form = await openTracking(page);
    form.productPattern = new RegExp(config.sku, 'i');
    await test.step('Request a single Samsung code for this confirmed guest order', async () => {
      await mail.verifyIdentity();
      if (await (await mail.inboxRows()).count()) throw Error('Unexpected prior verification message. Do not resubmit.');
      await form.requestVerificationCode(order, inbox + '@mailinator.com', { maxAttempts:1 });
    });
    await test.step('Use only a new Samsung verification message and open the order', async () => {
      await mailPage.bringToFront();
      const message = await mail.waitForOtpEmail({ timeoutMs:180000, intervalMs:3000 })
        .catch(() => { throw Error('PE guest order confirmed but no fresh Samsung verification email validated. Do not resubmit.'); });
      await page.bringToFront();
      await form.submitVerificationCode(message.otp, order);
    });
    await test.step('Check the same PE order number, status, product and order summary', async () => {
      const tracked = await form.validateTrackedOrder(order);
      expect(tracked.status).toBeTruthy();
      expect(tracked.hasProduct).toBe(true);
      expect(tracked.hasOrderSummary).toBe(true);
      evidence.recordBusinessEvidence(info, { suite:'DST', zephyrId:'SAM-25102', market:'PE', store:'BASE_STORE',
        orderCode, trackedInThisExecution:true, trackingStatus:tracked.status });
    });
  }
  return { inbox, arm:guard.arm, verify };
}
