import { test } from '@playwright/test';
import { verifyPeCheckoutPromotion } from '../../../../../flows/smb/guestCheckoutPromotion';

test.describe.configure({ timeout: 420000 });

test("SAM-25069 @dst @pe @base-store @p2 - Promotion message on checkout", async ({ browser }, info) => {
  await verifyPeCheckoutPromotion(browser, info);
});
