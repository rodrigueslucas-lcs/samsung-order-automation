import { test } from '@playwright/test';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';

test("SAM-25036 @dst @mx @epp @p2 - Select saved address", async ({ browser }, info) => {
  test.setTimeout(480000);
  await runDstStaticCase(browser, info, {"id": "SAM-25036", "market": "MX", "store": "EPP", "kind": "address-roundtrip"});
});

test("SAM-25038 @dst @mx @epp @p2 - Able to checkout with a New address", async ({ browser }, info) => {
  test.setTimeout(480000);
  await runDstStaticCase(browser, info, {"id": "SAM-25038", "market": "MX", "store": "EPP", "kind": "mx-address"});
});

test("SAM-25039 @dst @mx @epp @p2 - Different billing and shipping", async ({ browser }, info) => {
  test.setTimeout(480000);
  await runDstStaticCase(browser, info, {"id": "SAM-25039", "market": "MX", "store": "EPP", "kind": "mx-address"});
});

test("SAM-25037 @dst @mx @epp @p2 - Save option for reg user", async ({ browser }, info) => {
  test.setTimeout(480000);
  await runDstStaticCase(browser, info, {"id": "SAM-25037", "market": "MX", "store": "EPP", "kind": "mx-address"});
});

test("SAM-25035 @dst @mx @epp @p2 - Add/Edit saved/new address on checkout page", async ({ browser }, info) => {
  test.setTimeout(480000);
  await runDstStaticCase(browser, info, {"id": "SAM-25035", "market": "MX", "store": "EPP", "kind": "mx-address"});
});
