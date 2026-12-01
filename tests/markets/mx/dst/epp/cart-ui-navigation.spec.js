import { test } from '@playwright/test';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';

test.describe.configure({ timeout: 420000 });

test("SAM-25022 @dst @mx @epp @p1 - Cart page UI", async ({ browser }, info) => {
  await runDstStaticCase(browser, info, {"id": "SAM-25022", "market": "MX", "store": "EPP", "kind": "cart-ui"});
});
