import { test } from '@playwright/test';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';
import { withDstGuestScenario } from '../../../../../flows/smb/dstGuestRewards';
import { checkMxGuestBilling } from '../../../../../flows/smb/dstMxGuestBilling';

test("SAM-24992 @dst @mx @base-store @p1 - Select saved address", async ({ browser }, info) => {
  test.setTimeout(480000);
  await runDstStaticCase(browser, info, {"id": "SAM-24992", "market": "MX", "store": "BASE_STORE", "kind": "address-roundtrip"});
});

test("SAM-24994 @dst @mx @base-store @p1 - Able to checkout with a New address", async ({ browser }, info) => {
  test.setTimeout(480000);
  await runDstStaticCase(browser, info, {"id": "SAM-24994", "market": "MX", "store": "BASE_STORE", "kind": "mx-address"});
});

test("SAM-24996 @dst @mx @base-store @p2 - Different billing and shipping", async ({ browser }, info) => {
  test.setTimeout(480000);
  if (process.env.MX_QST_ENVIRONMENT !== 'S2') {
    return runDstStaticCase(browser, info, {"id": "SAM-24996", "market": "MX", "store": "BASE_STORE", "kind": "mx-address"});
  }
  await withDstGuestScenario(browser, info, 'MX', 'SAM-24996', (page, config) => checkMxGuestBilling(page, config, info));
});

test("SAM-24993 @dst @mx @base-store @p1 - Save option for reg user", async ({ browser }, info) => {
  test.setTimeout(480000);
  await runDstStaticCase(browser, info, {"id": "SAM-24993", "market": "MX", "store": "BASE_STORE", "kind": "mx-address"});
});

test("SAM-24991 @dst @mx @base-store @p1 - Add/Edit saved/new address on checkout page", async ({ browser }, info) => {
  test.setTimeout(480000);
  await runDstStaticCase(browser, info, {"id": "SAM-24991", "market": "MX", "store": "BASE_STORE", "kind": "mx-address"});
});
