import { test } from '@playwright/test';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';

test.describe.configure({ timeout: 420000 });

test("SAM-24882 @dst @co @base-store @p1 - Cart page UI", async ({ browser }, info) => {
  await runDstStaticCase(browser, info, {"id": "SAM-24882", "market": "CO", "store": "BASE_STORE", "kind": "cart-ui"});
});

test("SAM-24874 @dst @co @base-store @p1 - Validate the My account menu", async ({ browser }, info) => {
  await runDstStaticCase(browser, info, {"id": "SAM-24874", "market": "CO", "store": "BASE_STORE", "kind": "account-menu"});
});

test("SAM-24911 @dst @co @base-store @p1 - Verifiy Back to Top", async ({ browser }, info) => {
  await runDstStaticCase(browser, info, {"id": "SAM-24911", "market": "CO", "store": "BASE_STORE", "kind": "back-to-top"});
});
