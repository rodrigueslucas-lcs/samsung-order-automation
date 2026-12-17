import { expect, test } from '@playwright/test';
import MailinatorPage from '../../pages/MailinatorPage';
import GuestOrderTrackingPage from '../../pages/GuestOrderTrackingPage';
import evidence from '../../reporting/evidence/evidenceContext';
import { runClGuestOrder } from './clGuestDeliveryOrder';

export async function trackNewClGuestOrder(browser, info) {
  return runClGuestOrder(browser, info, 'SAM-24829', async ({ context, page, config, inbox, guestEmail, base }) => {
    const mailPage = await context.newPage();
    const mail = new MailinatorPage(mailPage, inbox);
    const tracking = new GuestOrderTrackingPage(page, {
      market: 'cl', environment: 'S2', currencyPattern: /\$\s*[\d,.]+/, productPattern: new RegExp(config.sku, 'i'),
    });
    const openTracking = async (target, form) => {
      await target.goto(base + 'mypage/orders', { waitUntil: 'domcontentloaded', timeout: 60000 });
      await expect(target).toHaveURL(base + 'mypage/orders');
      await form.validateGuestTrackingForm();
    };
    await test.step('Verify the S2 tracking form and the unique test inbox before checkout', async () => {
      const probe = await context.newPage();
      await openTracking(probe, new GuestOrderTrackingPage(probe, { market: 'cl', environment: 'S2' }));
      await probe.close();
      await mail.openInbox();
      await expect(await mail.inboxRows()).toHaveCount(0);
      await expect(mailPage.locator('tbody tr[data-id]')).toHaveCount(0);
      await page.bringToFront();
    });
    return created => test.step('Find this exact order using its email and a newly requested Samsung verification code', async () => {
      const order = created.orderCode.split('_')[0];
      await openTracking(page, tracking);
      const baselineMessageIds = await mail.snapshotMessageIds();
      const baselineOtpCodes = await mail.snapshotOtpCodes();
      await tracking.requestVerificationCode(order, guestEmail, { maxAttempts: 3 });
      await mailPage.bringToFront();
      const message = await mail.waitForOtpEmail({ baselineMessageIds, baselineOtpCodes, timeoutMs: 180000 })
        .catch(() => { throw Error('CL guest order confirmed but no fresh Samsung verification email was validated. Do not resubmit.'); });
      await page.bringToFront();
      await tracking.submitVerificationCode(message.otp, order);
      const result = await tracking.validateTrackedOrder(order);
      expect(result.status).toBeTruthy();
      expect(result.hasOrderSummary).toBe(true);
      expect(result.hasProduct).toBe(true);
      evidence.recordBusinessEvidence(info, { orderCode:order, trackingStatus:result.status, trackedInThisExecution:true });
    });
  });
}
