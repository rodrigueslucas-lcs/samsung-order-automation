import { test } from '@playwright/test';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';

test.describe.configure({ timeout: 420000 });

test("SAM-24843 @dst @cl @epp @p2 - Order Summary on cart page", async ({ browser }, info) => {
  await runDstStaticCase(browser, info, {"id": "SAM-24843", "market": "CL", "store": "EPP", "kind": "cart-summary"});
});

test("SAM-24852 @dst @cl @epp @p2 - Order Summary on checkout page", async ({ browser }, info) => {
  await runDstStaticCase(browser, info, {"id": "SAM-24852", "market": "CL", "store": "EPP", "kind": "checkout-summary"});
});

test("SAM-24853 @dst @cl @epp @p2 - Step 1 : Contact Details Section", async ({ browser }, info) => {
  await runDstStaticCase(browser, info, {"id": "SAM-24853", "market": "CL", "store": "EPP", "kind": "contact"});
});
