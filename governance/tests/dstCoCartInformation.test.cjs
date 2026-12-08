const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const vm=require('node:vm');
const {chromium,expect}=require('@playwright/test');
const source=fs.readFileSync('flows/smb/cartUi.cjs','utf8');
test('CO EPP uses loaded native information images plus explanatory text; missing/broken icons never pass',async()=>{
 const browser=await chromium.launch({headless:true});try{const page=await browser.newPage();
 const prove=vm.runInNewContext(source+'\ncartInformationIcons;',{require:id=>id==='@playwright/test'?{expect:expect.configure({timeout:300})}:require('../../flows/smb/cartPresentation'),module:{exports:{}}});
 const image='data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="24" height="24"%3E%3Crect width="24" height="24"/%3E%3C/svg%3E';
 const row=(src,text)=>`<div class="offers-wrapper"><img class="offers-icon" alt="" src='${src}'><p>${text}</p></div>`;
 await page.setContent('<main>'+row(image,'Compra en cuotas: condiciones TyC')+row(image,'Envío y entrega: condiciones TyC')+'</main>');
 assert.equal(await page.getByRole('main').getByRole('img',{name:'service-item-title-tooltip',exact:true}).count(),0);
 assert.equal(await prove(page,{market:'CO',store:'EPP'}),2);
 for(const html of ['<main></main>','<main><div class="offers-wrapper"><p>Envío gratis</p></div></main>','<main>'+row('data:image/png;base64,broken','Envío gratis')+'</main>','<main>'+row(image,'')+'</main>']){
  await page.setContent(html);await assert.rejects(prove(page,{market:'CO',store:'EPP'}));
 }
 await page.setContent('<main>'+row(image,'Envío gratis')+'</main>');await assert.rejects(prove(page,{market:'MX',store:'EPP'}));await assert.rejects(prove(page,{market:'CO',store:'BASE_STORE'}));
 }finally{await browser.close()}
});
