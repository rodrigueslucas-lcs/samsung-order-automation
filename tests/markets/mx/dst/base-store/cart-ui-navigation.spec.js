import { test } from '@playwright/test';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';

test.describe.configure({ timeout: 420000 });

test("SAM-24963 @dst @mx @base-store @p1 - Validate the My account menu", async ({ browser }, info) => {
  await runDstStaticCase(browser, info, {"id": "SAM-24963", "market": "MX", "store": "BASE_STORE", "kind": "account-menu"});
});

test("SAM-25001 @dst @mx @base-store @p1 - Verifiy Back to Top", async ({ browser }, info) => {
  await runDstStaticCase(browser, info, {"id": "SAM-25001", "market": "MX", "store": "BASE_STORE", "kind": "back-to-top"});
});
