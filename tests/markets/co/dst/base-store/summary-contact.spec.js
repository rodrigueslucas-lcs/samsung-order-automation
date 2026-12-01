import { test } from '@playwright/test';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';

test.describe.configure({ timeout: 420000 });

test("SAM-24884 @dst @co @base-store @p2 - Order Summary on cart page", async ({ browser }, info) => {
  await runDstStaticCase(browser, info, {"id": "SAM-24884", "market": "CO", "store": "BASE_STORE", "kind": "cart-summary"});
});

test("SAM-24889 @dst @co @base-store @p2 - Promotion message on checkout", async ({ browser }, info) => {
  await runDstStaticCase(browser, info, {"id": "SAM-24889", "market": "CO", "store": "BASE_STORE", "kind": "promotion"});
});

test("SAM-24925 @dst @co @base-store @p1 - Mobile Sticky checkout", async ({ browser }, info) => {
  await runDstStaticCase(browser, info, {"id": "SAM-24925", "market": "CO", "store": "BASE_STORE", "kind": "sticky"});
});
