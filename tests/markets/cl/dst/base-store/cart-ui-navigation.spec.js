import { test } from '@playwright/test';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';

test.describe.configure({ timeout: 420000 });

test("SAM-24791 @dst @cl @base-store @p1 - Cart page UI", async ({ browser }, info) => {
  await runDstStaticCase(browser, info, {"id": "SAM-24791", "market": "CL", "store": "BASE_STORE", "kind": "cart-ui"});
});

test("SAM-24821 @dst @cl @base-store @p1 - Verifiy Back to Top", async ({ browser }, info) => {
  await runDstStaticCase(browser, info, {"id": "SAM-24821", "market": "CL", "store": "BASE_STORE", "kind": "back-to-top"});
});
