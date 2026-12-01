import { test } from '@playwright/test';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';

test.describe.configure({ timeout: 420000 });

test("SAM-24978 @dst @mx @base-store @p2 - Promotion message on checkout", async ({ browser }, info) => {
  await runDstStaticCase(browser, info, {"id": "SAM-24978", "market": "MX", "store": "BASE_STORE", "kind": "promotion"});
});
