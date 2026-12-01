import { test } from '@playwright/test';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';

test.describe.configure({ timeout: 420000 });

test("SAM-25024 @dst @mx @epp @p2 - Order Summary on cart page", async ({ browser }, info) => {
  await runDstStaticCase(browser, info, {"id": "SAM-25024", "market": "MX", "store": "EPP", "kind": "cart-summary"});
});

test("SAM-25033 @dst @mx @epp @p2 - Order Summary on checkout page", async ({ browser }, info) => {
  await runDstStaticCase(browser, info, {"id": "SAM-25033", "market": "MX", "store": "EPP", "kind": "checkout-summary"});
});

test("SAM-25032 @dst @mx @epp @p2 - Checkout button on cart page", async ({ browser }, info) => {
  await runDstStaticCase(browser, info, {"id": "SAM-25032", "market": "MX", "store": "EPP", "kind": "checkout-cta"});
});
