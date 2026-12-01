import { test } from '@playwright/test';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';

test.describe.configure({ timeout: 420000 });

test("SAM-25020 @dst @mx @epp @p1 - Facets/Filter on PLP", async ({ browser }, info) => {
  await runDstStaticCase(browser, info, {"id": "SAM-25020", "market": "MX", "store": "EPP", "kind": "facets"});
});

test("SAM-25021 @dst @mx @epp @p1 - Able to add to Cart from PDP", async ({ browser }, info) => {
  await runDstStaticCase(browser, info, {"id": "SAM-25021", "market": "MX", "store": "EPP", "kind": "pdp-add"});
});
