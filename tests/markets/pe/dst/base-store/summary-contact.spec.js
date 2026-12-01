import { test } from '@playwright/test';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';

test.describe.configure({ timeout: 420000 });

test("SAM-25069 @dst @pe @base-store @p2 - Promotion message on checkout", async ({ browser }, info) => {
  await runDstStaticCase(browser, info, {"id": "SAM-25069", "market": "PE", "store": "BASE_STORE", "kind": "promotion"});
});
