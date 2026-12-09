const {expect}=require('@playwright/test');
const COMPANY={companyEmail:'co-qst-company@mailinator.com',companyName:'QA Automation',companyId:'9001234567',companyPhone:'3001234567'};
async function fillCoCompanyContact(page){
 const url=new URL(page.url());
 if(!['stg.shop.samsung.com','stg2.shop.samsung.com'].includes(url.hostname)||!/^\/co\/(?:multistore\/([a-z0-9_]+)\/\1\/)?checkout\/one$/.test(url.pathname)||url.searchParams.get('step')!=='CHECKOUT_STEP_CONTACT_INFO')throw Error('CO_COMPANY_CONTACT_SCOPE_INVALID');
 const natural=page.getByRole('checkbox',{name:'Persona Natural',exact:true});
 if(await natural.isVisible())await natural.check();
 const company=page.locator('input[name="purchaseCompany"]');
 await expect(company).toBeVisible();await company.check();await expect(company).toBeChecked();
 for(const [name,value] of Object.entries(COMPANY)){
  const field=page.locator(`input[name="${name}"]`);await expect(field).toBeVisible();await field.fill(value);await expect(field).toHaveValue(value);
  if(!await field.evaluate(el=>el.checkValidity()))throw Error('CO_COMPANY_CONTACT_NATIVE_INVALID');
 }
 return{companySelected:true,companyFieldsProven:true,profileWritePerformed:false};
}
module.exports={fillCoCompanyContact};