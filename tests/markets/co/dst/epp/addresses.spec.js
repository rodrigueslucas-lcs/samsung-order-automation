import { test } from '@playwright/test';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';

test("SAM-24946 @dst @co @epp @p2 - Able to checkout with a New address", async ({ browser }, info) => {
  test.setTimeout(480000);
  await runDstStaticCase(browser, info, {"id": "SAM-24946", "market": "CO", "store": "EPP", "kind": "co-address"});
});

test("SAM-24947 @dst @co @epp @p2 - Different billing and shipping", async ({ browser }, info) => {
  test.setTimeout(480000);
  await runDstStaticCase(browser, info, {"id": "SAM-24947", "market": "CO", "store": "EPP", "kind": "co-address"});
});

test("SAM-24943 @dst @co @epp @p2 - Add/Edit saved/new address on checkout page", async ({ browser }, info) => {
  test.setTimeout(480000);
  await runDstStaticCase(browser, info, {"id": "SAM-24943", "market": "CO", "store": "EPP", "kind": "co-address"});
});

test("SAM-24945 @dst @co @epp @p2 - Save option for reg user", async ({ browser }, info) => {
  test.setTimeout(480000);
  await runDstStaticCase(browser, info, {"id": "SAM-24945", "market": "CO", "store": "EPP", "kind": "save-addresses"});
});
