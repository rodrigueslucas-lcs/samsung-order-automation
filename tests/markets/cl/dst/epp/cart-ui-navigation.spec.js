import { test } from '@playwright/test';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';

test.describe.configure({ timeout: 420000 });

test("SAM-24841 @dst @cl @epp @p1 - Cart page UI", async ({ browser }, info) => {
  await runDstStaticCase(browser, info, {"id": "SAM-24841", "market": "CL", "store": "EPP", "kind": "cart-ui"});
});

test("SAM-24863 @dst @cl @epp @p2 - Verifiy Back to Top", async ({ browser }, info) => {
  await runDstStaticCase(browser, info, {"id": "SAM-24863", "market": "CL", "store": "EPP", "kind": "back-to-top"});
});
