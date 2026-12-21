import { test } from '@playwright/test';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';

test("SAM-25129 @dst @pe @epp @p2 - Select saved address", async ({ browser }, info) => {
  test.setTimeout(480000);
  await runDstStaticCase(browser, info, {"id": "SAM-25129", "market": "PE", "store": "EPP", "kind": "pe-address"});
});

test("SAM-25131 @dst @pe @epp @p2 - Able to checkout with a New address", async ({ browser }, info) => {
  test.setTimeout(480000);
  await runDstStaticCase(browser, info, {"id": "SAM-25131", "market": "PE", "store": "EPP", "kind": "pe-address"});
});

test("SAM-25132 @dst @pe @epp @p2 - Different billing and shipping", async ({ browser }, info) => {
  test.setTimeout(480000);
  await runDstStaticCase(browser, info, {"id": "SAM-25132", "market": "PE", "store": "EPP", "kind": "pe-address"});
});

test("SAM-25130 @dst @pe @epp @p2 - Save option for reg user", async ({ browser }, info) => {
  test.setTimeout(480000);
  await runDstStaticCase(browser, info, {"id": "SAM-25130", "market": "PE", "store": "EPP", "kind": "save-addresses"});
});

test("SAM-25128 @dst @pe @epp @p2 - Add/Edit saved/new address on checkout page", async ({ browser }, info) => {
  test.setTimeout(480000);
  await runDstStaticCase(browser, info, {"id": "SAM-25128", "market": "PE", "store": "EPP", "kind": "pe-address"});
});

test("SAM-25135 @dst @pe @epp @p2 - Validate Invalid address details on checkout page", async ({ browser }, info) => {
  test.setTimeout(480000);
  await runDstStaticCase(browser, info, {"id": "SAM-25135", "market": "PE", "store": "EPP", "kind": "pe-address"});
});
