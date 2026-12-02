import { test } from '@playwright/test';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';

test("SAM-24992 @dst @mx @base-store @p1 - Select saved address", async ({ browser }, info) => {
  test.setTimeout(480000);
  await runDstStaticCase(browser, info, {"id": "SAM-24992", "market": "MX", "store": "BASE_STORE", "kind": "mx-address"});
});

test("SAM-24994 @dst @mx @base-store @p1 - Able to checkout with a New address", async ({ browser }, info) => {
  test.setTimeout(480000);
  await runDstStaticCase(browser, info, {"id": "SAM-24994", "market": "MX", "store": "BASE_STORE", "kind": "mx-address"});
});

test("SAM-24996 @dst @mx @base-store @p2 - Different billing and shipping", async ({ browser }, info) => {
  test.setTimeout(480000);
  await runDstStaticCase(browser, info, {"id": "SAM-24996", "market": "MX", "store": "BASE_STORE", "kind": "mx-address"});
});

test("SAM-24993 @dst @mx @base-store @p1 - Save option for reg user", async ({ browser }, info) => {
  test.setTimeout(480000);
  await runDstStaticCase(browser, info, {"id": "SAM-24993", "market": "MX", "store": "BASE_STORE", "kind": "mx-address"});
});

test("SAM-24991 @dst @mx @base-store @p1 - Add/Edit saved/new address on checkout page", async ({ browser }, info) => {
  test.setTimeout(480000);
  await runDstStaticCase(browser, info, {"id": "SAM-24991", "market": "MX", "store": "BASE_STORE", "kind": "mx-address"});
});
