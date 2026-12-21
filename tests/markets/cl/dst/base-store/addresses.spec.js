import { test } from '@playwright/test';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';

test("SAM-24812 @dst @cl @base-store @p1 - Select saved address", async ({ browser }, info) => {
  test.setTimeout(480000);
  await runDstStaticCase(browser, info, {"id": "SAM-24812", "market": "CL", "store": "BASE_STORE", "kind": "cl-address"});
});

test("SAM-24814 @dst @cl @base-store @p1 - Able to checkout with a New address", async ({ browser }, info) => {
  test.setTimeout(480000);
  await runDstStaticCase(browser, info, {"id": "SAM-24814", "market": "CL", "store": "BASE_STORE", "kind": "cl-address"});
});

test("SAM-24816 @dst @cl @base-store @p1 - Different billing and shipping", async ({ browser }, info) => {
  test.setTimeout(480000);
  await runDstStaticCase(browser, info, {"id": "SAM-24816", "market": "CL", "store": "BASE_STORE", "kind": "cl-address"});
});

test("SAM-24813 @dst @cl @base-store @p1 - Save option for reg user", async ({ browser }, info) => {
  test.setTimeout(480000);
  await runDstStaticCase(browser, info, {"id": "SAM-24813", "market": "CL", "store": "BASE_STORE", "kind": "save-addresses"});
});

test("SAM-24811 @dst @cl @base-store @p1 - Add/Edit saved/new address on checkout page", async ({ browser }, info) => {
  test.setTimeout(480000);
  await runDstStaticCase(browser, info, {"id": "SAM-24811", "market": "CL", "store": "BASE_STORE", "kind": "cl-address"});
});
