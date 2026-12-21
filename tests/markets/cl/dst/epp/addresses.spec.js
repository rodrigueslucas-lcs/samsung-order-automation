import { test } from '@playwright/test';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';

test("SAM-24855 @dst @cl @epp @p2 - Select saved address", async ({ browser }, info) => {
  test.setTimeout(480000);
  await runDstStaticCase(browser, info, {"id": "SAM-24855", "market": "CL", "store": "EPP", "kind": "cl-address"});
});

test("SAM-24857 @dst @cl @epp @p2 - Able to checkout with a New address", async ({ browser }, info) => {
  test.setTimeout(480000);
  await runDstStaticCase(browser, info, {"id": "SAM-24857", "market": "CL", "store": "EPP", "kind": "cl-address"});
});

test("SAM-24858 @dst @cl @epp @p2 - Different billing and shipping", async ({ browser }, info) => {
  test.setTimeout(480000);
  await runDstStaticCase(browser, info, {"id": "SAM-24858", "market": "CL", "store": "EPP", "kind": "cl-address"});
});

test("SAM-24856 @dst @cl @epp @p2 - Save option for reg user", async ({ browser }, info) => {
  test.setTimeout(480000);
  await runDstStaticCase(browser, info, {"id": "SAM-24856", "market": "CL", "store": "EPP", "kind": "save-addresses"});
});

test("SAM-24854 @dst @cl @epp @p2 - Add/Edit saved/new address on checkout page", async ({ browser }, info) => {
  test.setTimeout(480000);
  await runDstStaticCase(browser, info, {"id": "SAM-24854", "market": "CL", "store": "EPP", "kind": "cl-address"});
});
