import { test } from '@playwright/test';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';

test.describe.configure({ timeout: 420000 });

test("SAM-25114 @dst @pe @epp @p1 - Cart page UI", async ({ browser }, info) => {
  await runDstStaticCase(browser, info, {"id": "SAM-25114", "market": "PE", "store": "EPP", "kind": "cart-ui"});
});

test("SAM-25137 @dst @pe @epp @p2 - Verifiy Back to Top", async ({ browser }, info) => {
  await runDstStaticCase(browser, info, {"id": "SAM-25137", "market": "PE", "store": "EPP", "kind": "back-to-top"});
});
