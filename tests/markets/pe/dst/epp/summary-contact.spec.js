import { test } from '@playwright/test';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';

test.describe.configure({ timeout: 420000 });

test("SAM-25116 @dst @pe @epp @p2 - Order Summary on cart page", async ({ browser }, info) => {
  await runDstStaticCase(browser, info, {"id": "SAM-25116", "market": "PE", "store": "EPP", "kind": "cart-summary"});
});

test("SAM-25126 @dst @pe @epp @p2 - Order Summary on checkout page", async ({ browser }, info) => {
  await runDstStaticCase(browser, info, {"id": "SAM-25126", "market": "PE", "store": "EPP", "kind": "checkout-summary"});
});

test("SAM-25127 @dst @pe @epp @p2 - Step 1: Contact Details", async ({ browser }, info) => {
  await runDstStaticCase(browser, info, {"id": "SAM-25127", "market": "PE", "store": "EPP", "kind": "contact"});
});
