import { test } from '@playwright/test';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';

test.describe.configure({ timeout: 420000 });

test("SAM-25062 @dst @pe @base-store @p1 - Cart page UI", async ({ browser }, info) => {
  await runDstStaticCase(browser, info, {"id": "SAM-25062", "market": "PE", "store": "BASE_STORE", "kind": "cart-ui"});
});

test("SAM-25094 @dst @pe @base-store @p1 - Verifiy Back to Top", async ({ browser }, info) => {
  await runDstStaticCase(browser, info, {"id": "SAM-25094", "market": "PE", "store": "BASE_STORE", "kind": "back-to-top"});
});
