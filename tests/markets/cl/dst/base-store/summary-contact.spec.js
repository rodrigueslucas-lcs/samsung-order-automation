import { test } from '@playwright/test';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';
import { verifyClCheckoutPromotion } from '../../../../../flows/cl/dstGuestPromotion';
import { verifyClGuestSticky } from '../../../../../flows/cl/dstGuestSticky';

test.describe.configure({ timeout: 420000 });

test("SAM-24809 @dst @cl @base-store @p2 - Order Summary on checkout page", async ({ browser }, info) => {
  await runDstStaticCase(browser, info, {"id": "SAM-24809", "market": "CL", "store": "BASE_STORE", "kind": "checkout-summary"});
});

test("SAM-24798 @dst @cl @base-store @p2 @guest - Promotion message on checkout", async ({ browser }, info) => {
  await verifyClCheckoutPromotion(browser, info);
});

test("SAM-24835 @dst @cl @base-store @p2 @guest - Mobile Sticky checkout", async ({ browser }, info) => {
  await verifyClGuestSticky(browser, info);
});
