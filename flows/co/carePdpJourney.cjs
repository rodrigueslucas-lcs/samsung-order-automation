const desktopViewport = require('../../utils/desktopViewport.cjs');
const {test}=require('@playwright/test');
const care=require('../smb/cartServices.cjs');

// Operator-approved deviation: product from PDP, SC+ selected in Cart.
// This does not assert that the PDP itself offers an SC+ selector.
async function runCoCarePdpCartJourney(browser,config,{addProduct}={}){
 care.serviceScope(config);
 if(config.market!=='CO'||config.environment!=='S2'||config.sku!=='SM-A346MLVELTC'||config.scPlusPlanSku!=='P-GT-NCXCS0HV'||typeof addProduct!=='function')throw Error('CO_CARE_APPROVED_PDP_CART_CONTRACT_REQUIRED');
 const context=await browser.newContext({storageState:{cookies:[],origins:[]},...desktopViewport.desktopOptions({width:1440,height:900})});
 try{
  const page=await context.newPage();
  await test.step('Add the approved A34 from PDP in a fresh guest cart',()=>addProduct(page,config));
  const proof=await test.step('Apply SC+ in Cart and prove the linked quote, persistence and removal',()=>care.runCoCareJourney(page,config));
  return{...proof,pdpProductAdded:true,officialPdpServiceOriginProven:false,operatorApprovedEquivalence:true,acceptancePath:'PDP_PRODUCT_CART_SC_PLUS',approvalDate:'2026-12-14',formalHomologation:false};
 }finally{await context.close();}
}
module.exports={runCoCarePdpCartJourney};
