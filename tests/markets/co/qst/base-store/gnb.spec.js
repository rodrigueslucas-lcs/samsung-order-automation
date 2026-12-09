import {test} from '@playwright/test';
import coConfig from '../../../../../config/markets/co';
import coGnb from '../../../../../flows/co/gnb.cjs';
import evidenceContext from '../../../../../reporting/evidence/evidenceContext';
import metadata from '../../../../../utils/qstCoEvidenceMetadata';

// Only this borrowed-context case delegates evidence to the mandatory CDP
// capture. Other CO specs retain their existing Playwright fixture tracing.
test.use({trace:'off'});
test('SAM-24875 @qst @co @base-store @safe - GNB menu',async({},testInfo)=>{
 const config=coConfig.getCoQstConfig();
 evidenceContext.recordBusinessEvidence(testInfo,metadata.getCoQstEvidenceMetadata('SAM-24875'));
 const proof=await test.step('Validate the CO global navigation and follow its native category to BC',()=>coGnb.validateCoPreQaGnb(config,{testInfo}));
 evidenceContext.recordBusinessEvidence(testInfo,{market:'CO',suite:'QST',zephyrId:'SAM-24875',environment:config.environment,...proof});
});