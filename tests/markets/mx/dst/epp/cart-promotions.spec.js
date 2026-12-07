import { test } from '@playwright/test';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';

test('SAM-25025 @dst @mx @epp @p2 - bogo cart contract', async ({ browser }, info) => {
  test.setTimeout(420000);
  await runDstStaticCase(browser, info, {"id": "SAM-25025", "market": "MX", "store": "EPP", "kind": "cart-promotion"});
});
