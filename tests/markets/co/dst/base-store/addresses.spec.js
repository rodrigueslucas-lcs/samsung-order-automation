import { test } from '@playwright/test';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';

test("SAM-24906 @dst @co @base-store @p2 - Different billing and shipping", async ({ browser }, info) => {
  test.setTimeout(480000);
  await runDstStaticCase(browser, info, {"id": "SAM-24906", "market": "CO", "store": "BASE_STORE", "kind": "co-address"});
});

test("SAM-24901 @dst @co @base-store @p1 - Add/Edit saved/new address on checkout page", async ({ browser }, info) => {
  test.setTimeout(480000);
  await runDstStaticCase(browser, info, {"id": "SAM-24901", "market": "CO", "store": "BASE_STORE", "kind": "co-address"});
});
