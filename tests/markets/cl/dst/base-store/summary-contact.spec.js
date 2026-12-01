import { test } from '@playwright/test';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';

test.describe.configure({ timeout: 420000 });

test("SAM-24809 @dst @cl @base-store @p2 - Order Summary on checkout page", async ({ browser }, info) => {
  await runDstStaticCase(browser, info, {"id": "SAM-24809", "market": "CL", "store": "BASE_STORE", "kind": "checkout-summary"});
});

test("SAM-24798 @dst @cl @base-store @p2 - Promotion message on checkout", async ({ browser }, info) => {
  await runDstStaticCase(browser, info, {"id": "SAM-24798", "market": "CL", "store": "BASE_STORE", "kind": "promotion"});
});

test("SAM-24835 @dst @cl @base-store @p2 - Mobile Sticky checkout", async ({ browser }, info) => {
  await runDstStaticCase(browser, info, {"id": "SAM-24835", "market": "CL", "store": "BASE_STORE", "kind": "sticky"});
});
