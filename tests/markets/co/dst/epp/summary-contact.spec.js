import { test } from '@playwright/test';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';

test.describe.configure({ timeout: 420000 });

test("SAM-24933 @dst @co @epp @p2 - Order Summary on cart page", async ({ browser }, info) => {
  await runDstStaticCase(browser, info, {"id": "SAM-24933", "market": "CO", "store": "EPP", "kind": "cart-summary"});
});

test("SAM-24941 @dst @co @epp @p2 - Order Summary on checkout page", async ({ browser }, info) => {
  await runDstStaticCase(browser, info, {"id": "SAM-24941", "market": "CO", "store": "EPP", "kind": "checkout-summary"});
});

test("SAM-24940 @dst @co @epp @p2 - Checkout button on cart page", async ({ browser }, info) => {
  await runDstStaticCase(browser, info, {"id": "SAM-24940", "market": "CO", "store": "EPP", "kind": "checkout-cta"});
});
