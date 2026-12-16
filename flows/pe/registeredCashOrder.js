import {test,expect} from '@playwright/test';
import {reachPeRegisteredPayment} from './storefrontCheckout';
import OrderConfirmationPage from '../../pages/OrderConfirmationPage';
import orderAttempt from '../../utils/peCardOrderAttempt.cjs';
import causal from '../../utils/causalOrderReadback.cjs';

export async function completePeRegisteredCashOrder(page,config){
 const id='SAM-25096';orderAttempt.assertAvailable(config,{id});
 const hold = require('../../utils/qstSubmissionHold.cjs').submissionHold('PE', config.environment, id);
 hold.assertClear();
 const api=`https://${config.environment.toLowerCase()}-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/pe`;
 let native;const observe=r=>{const u=new URL(r.url());if(r.ok()&&r.request().method()==='GET'&&u.origin+u.pathname===api+'/users/current/carts/current')native=r;};
 page.on('response',observe);
 try{
  const {payment}=await reachPeRegisteredPayment(page,config,{expectedPaymentMode:/^Pago Efectivo\b/i});
  await expect.poll(()=>Boolean(native),{timeout:30000}).toBe(true);
  const authorization=await native.request().headerValue('authorization');
  const read=async suffix=>{const r=await page.context().request.get(api+suffix,{headers:authorization?{authorization}:{},maxRedirects:0,timeout:30000});if(!r.ok())throw Error('PE_CASH_OWN_ORDER_READ_UNAVAILABLE_NO_SUBMIT_RETRY');return r.json();};
  const cart=await read('/users/current/carts/current?fields=FULL');
  if(cart.entries?.length!==1||cart.entries[0].product?.code!==config.sku||cart.entries[0].quantity!==1)throw Error('PE_CASH_SINGLE_CONTROLLED_PRODUCT_REQUIRED');
  const total=cart.totalPrice?.value;
  if(!(total>0&&total<=10000))throw Error('PE_CASH_OFFICIAL_MAXIMUM_10000_PEN_REQUIRED');
  await test.step('Select the native Pago Efectivo method within the official amount limit',()=>payment.selectPagoEfectivo());
  const reader=causal.createCausalOrderReadback({market:'PE',site:'pe'},{read,sku:config.sku,quantity:1,expectedTotal:total});
  const baseline=await reader.beforeSubmit(),journal=orderAttempt.begin(page,config,{id});
  hold.begin();
  const result=await test.step('Submit the authorized Cash order exactly once',async()=>{
    try { return await payment.submitSelectedPaymentMode(); }
    catch(error) { hold.recordKnownRejection(error); }
  });
  if(/^PE\d{6}-\d{8}(?:_\d+)?$/.test(result.orderCode||''))journal.candidate(result.orderCode);
  const receipt=page.context().pages().find(p=>{try{const u=new URL(p.url());return u.origin===config.baseUrl.origin&&u.pathname.startsWith('/pe/orderConfirmation');}catch{return false;}})||page;
  const visible=await test.step('Validate the Samsung Cash receipt before reconciling its exact new order',()=>new OrderConfirmationPage(receipt).validateOrderCreated());
  if(!result.orderCode||!visible.includes(result.orderCode.split('_')[0]))throw Error('PE_CASH_RECEIPT_REFERENCE_MISMATCH');
  const created=await reader.afterSubmit(baseline,{confirmedOrderCode:result.orderCode});
  if(!created)throw Error('PE_CASH_NEW_ORDER_UNPROVEN_RECONCILE_NO_RETRY');
  if(result.orderCode&&result.orderCode.split('_')[0]!==created.orderCode.split('_')[0])throw Error('PE_CASH_ORDER_REFERENCE_MISMATCH');
  journal.observe(created.orderCode);
  expect(visible).toContain(created.orderCode.split('_')[0]);
  journal.confirm(created.orderCode);
  hold.confirmed(created.orderCode);
  return{orderCode:created.orderCode,paymentMode:'Pago Efectivo',outcome:result.type,total,officialMaximum:10000,confirmationValidated:true,causalOrderReadback:true,authorizedSubmit:true,environment:config.environment};
 }finally{page.off('response',observe);}
}
