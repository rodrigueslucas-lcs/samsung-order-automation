import { test } from '@playwright/test';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';

test('SAM-24844 @dst @cl @epp @p2 - bogo cart contract', async ({ browser }, info) => {
  test.setTimeout(420000);
  await runDstStaticCase(browser, info, {"id": "SAM-24844", "market": "CL", "store": "EPP", "kind": "cart-promotion"});
});
