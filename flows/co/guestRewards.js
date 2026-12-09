import {test,expect} from '@playwright/test';
import assertions from '../smb/dstCartAssertions';
import {verifyDstGuestIdentity} from '../smb/dstGuestRewards';
import evidence from '../../reporting/evidence/evidenceContext';

export async function runCoGuestRewards(page,config,info,actions,adapters={}){
 const verify=adapters.verifyGuest||verifyDstGuestIdentity;
 const prove=adapters.validateRewardsText||assertions.validateRewardsText;
 await test.step('Prove a clean anonymous CO identity before preparing its guest cart',()=>verify(page,config,'CO'));
 const cart=await actions.addCart();const stages=[];
 const stage=async name=>{const proof=await test.step(`Prove Rewards text and actual tooltip on CO guest ${name}`,()=>prove(page,name));stages.push(name);evidence.recordBusinessEvidence(info,{suite:'QST',market:'CO',store:'BASE_STORE',zephyrId:'SAM-24886',identity:'guest',...proof});};
 await stage('cart');
 await test.step('Continue as guest and complete existing native Contact fields',async()=>{await actions.checkout(cart);await actions.contact();});
 await stage('checkout');
 await test.step('Complete approved guest delivery and reach Payment without submitting',()=>actions.delivery());
 await expect(page).toHaveURL(/CHECKOUT_STEP_PAYMENT/);await stage('payment');
 expect(stages.join(',')).toBe('cart,checkout,payment');
 return{stages,guestIdentityProven:true,paymentSubmitted:false,orderCreated:false};
}
