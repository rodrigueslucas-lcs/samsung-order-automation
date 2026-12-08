import { test } from '@playwright/test';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';

test("SAM-24951 @dst @co @epp @p2 - Validate switching between delivery modes or saved/new address", async ({ browser }, info) => {
  test.setTimeout(480000);
  await runDstStaticCase(browser, info, { id: 'SAM-24951', market: 'CO', store: 'EPP', kind: 'address-roundtrip' });
});

test("SAM-24944 @dst @co @epp @p2 - Select saved address", async ({ browser }, info) => {
  test.setTimeout(480000);
  await runDstStaticCase(browser, info, { id: 'SAM-24944', market: 'CO', store: 'EPP', kind: 'address-roundtrip' });
});

