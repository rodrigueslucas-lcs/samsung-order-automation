import { test } from '@playwright/test';
import { addProductFromPreQaBc } from '../../../../../flows/smb/preQaBcCart';
import pilot from '../../../../../utils/dstPilot.cjs';
import evidenceContext from '../../../../../reporting/evidence/evidenceContext';
import safety from '../../../../../flows/smb/dstPilotSafety';
import cdpTrace from '../../../../../utils/dstCdpTrace.cjs';

// Mandatory real-context trace replaces the automatic test-only CDP archive.
test.use({ screenshot: 'off', trace: 'off' });
test('SAM-24969 @dst @mx @base-store @pilot - Add product from BC page', async ({}, testInfo) => {
  test.setTimeout(420000);
  pilot.selectPilot({ market: 'MX', ids: 'SAM-24969', environment: process.env.MX_QST_ENVIRONMENT || 'S2' });
  evidenceContext.recordBusinessEvidence(testInfo, pilot.evidence('SAM-24969', 'S2'));
  testInfo.annotations.push({ type: 'official-definition-source', description: 'Detailed offline export MX_QST_37!A34:I34; price and colour requirements preserved.' });
  await test.step('Select the approved BC A06 variant, prove native price/colour and persisted SKU quantity', async () => {
    const result = await addProductFromPreQaBc({
      market: 'mx', sku: 'SM-A065MLBALTM', plpPath: '/mx/smartphones/all-smartphones/', pdpBuyingTool: true, testInfo,
      startTrace: cdpTrace.startDstCdpTrace,
      preparePage: page => safety.installPilotSafety(page, testInfo, 'SAM-24969', 'S2'),
    });
    evidenceContext.recordBusinessEvidence(testInfo, { ...result, suite: 'DST', zephyrId: 'SAM-24969' });
  });
});
