import {test,expect} from '@playwright/test';
import {reachPeGuestPayment} from './storefrontCheckout';
import OrderConfirmationPage from '../../pages/OrderConfirmationPage';
import orderAttempt from '../../utils/peCardOrderAttempt.cjs';
import safetyPay from './safetyPaySandbox.cjs';

export async function completePeInternetBankingOrder(page,config){
  const id='SAM-25097';
  orderAttempt.assertAvailable(config,{id});
  const hold = require('../../utils/qstSubmissionHold.cjs').submissionHold('PE', config.environment, id);
  hold.assertClear();
  const {payment}=await reachPeGuestPayment(page,config,{expectedPaymentMode:/^Banca por Internet\b/i,requireQuantityOne:true});
  await test.step('Select the native Internet Banking payment method',()=>payment.selectBancaPorInternet());
  const journal=orderAttempt.begin(page,config,{id});
  hold.begin();
  const result=await test.step('Submit the authorized Internet Banking order exactly once',async()=>{
    try { return await payment.submitSelectedPaymentMode(); }
    catch(error) { hold.recordKnownRejection(error); }
  });
  if(!/^PE\d{6}-\d{8}(?:_\d+)?$/.test(result.orderCode||''))throw Error('PE_BANKING_ORDER_UNCONFIRMED_RECONCILE_BEFORE_RETRY');
  journal.candidate(result.orderCode); // A provider reference alone is never confirmation.
  const outcome=await safetyPay.resolvePePaymentOutcomePage(page,result);
  if(new URL(outcome.url()).origin!=='https://sandbox-gateway.safetypay.com')throw Error('PE_BANKING_SANDBOX_HANDOFF_UNPROVEN_NO_RETRY');
  await test.step('Complete the existing genuine SafetyPay test-bank attempt once',()=>safetyPay.completePeSafetyPaySandbox(outcome,{orderCode:result.orderCode,storefrontOrigin:config.baseUrl.origin}));
  if(new URL(outcome.url()).origin!==config.baseUrl.origin)throw Error('PE_BANKING_SAMSUNG_CONFIRMATION_REQUIRED_NO_RETRY');
  await test.step('Validate the new Samsung order confirmation and matching Order ID',async()=>{
    const visible=await new OrderConfirmationPage(outcome).validateOrderCreated();
    expect(visible).toContain(result.orderCode.split('_')[0].replace(/^PE/,''));
  });
  journal.observe(result.orderCode);journal.confirm(result.orderCode);
  hold.confirmed(result.orderCode);
  return{orderCode:result.orderCode,paymentMode:'Internet Banking',outcome:result.type,confirmationValidated:true,authorizedSubmit:true,environment:config.environment};
}
