import { test } from '@playwright/test';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';

test("SAM-25085 @dst @pe @base-store @p1 - Select saved address", async ({ browser }, info) => {
  test.setTimeout(480000);
  await runDstStaticCase(browser, info, {"id": "SAM-25085", "market": "PE", "store": "BASE_STORE", "kind": "pe-address"});
});

test("SAM-25087 @dst @pe @base-store @p1 - Able to checkout with a New address", async ({ browser }, info) => {
  test.setTimeout(480000);
  await runDstStaticCase(browser, info, {"id": "SAM-25087", "market": "PE", "store": "BASE_STORE", "kind": "pe-address"});
});

test("SAM-25089 @dst @pe @base-store @p1 - Different billing and shipping", async ({ browser }, info) => {
  test.setTimeout(480000);
  await runDstStaticCase(browser, info, {"id": "SAM-25089", "market": "PE", "store": "BASE_STORE", "kind": "pe-address"});
});

test("SAM-25086 @dst @pe @base-store @p1 - Save option for reg user", async ({ browser }, info) => {
  test.setTimeout(480000);
  await runDstStaticCase(browser, info, {"id": "SAM-25086", "market": "PE", "store": "BASE_STORE", "kind": "save-addresses"});
});

test("SAM-25084 @dst @pe @base-store @p1 - Add/Edit saved/new address on checkout page", async ({ browser }, info) => {
  test.setTimeout(480000);
  await runDstStaticCase(browser, info, {"id": "SAM-25084", "market": "PE", "store": "BASE_STORE", "kind": "pe-address"});
});
