import {test} from './mxQst.fixture';
import {completeMxPaypalOrder} from '../../../../../flows/mx/paypalOrder';
import evidenceContext from '../../../../../reporting/evidence/evidenceContext.js';
import metadata from '../../../../../utils/qstEvidenceMetadata.js';
import paypalAttempt from '../../../../../utils/mxPaypalOrderAttempt.cjs';

// Provider credentials must never enter Playwright trace/network attachments.
test.use({trace:'off',screenshot:'off',video:'off'});
test.describe.configure({timeout:420000});
test('SAM-25004 @qst @mx @base-store @destructive - Complete PayPal sandbox payment and validate the order',async({browser,mxConfig},testInfo)=>{
  evidenceContext.recordBusinessEvidence(testInfo,metadata.getMxQstEvidenceMetadata('SAM-25004'));
  let result;
  try {result=await completeMxPaypalOrder(browser,mxConfig,testInfo);}
  catch(error){
    if(paypalAttempt.isAttemptBlocked(error))test.skip(true,error.message);
    throw error;
  }
  evidenceContext.recordBusinessEvidence(testInfo,{...result,authorizedSubmit:true,outcome:'CONFIRMATION'});
  await testInfo.attach('MX PayPal Order Evidence',{body:Buffer.from(JSON.stringify(result)),contentType:'application/json'});
  console.log('MX_QST_PAYPAL_ORDER',JSON.stringify({orderCode:result.orderCode,outcome:'CONFIRMATION'}));
});
