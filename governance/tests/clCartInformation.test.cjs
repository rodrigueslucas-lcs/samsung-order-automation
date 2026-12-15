const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {chromium,expect}=require('@playwright/test');
test('CL Base and EPP use their native focusable summary icon; missing, decorative-only and invisible substitutes fail',async()=>{
 const browser=await chromium.launch({headless:true});try{
  const page=await browser.newPage();
  const prove=vm.runInNewContext(fs.readFileSync('flows/smb/cartUi.cjs','utf8')+'\ncartInformationIcons;',{require:id=>id==='@playwright/test'?{expect:expect.configure({timeout:250})}:require('../../flows/smb/cartPresentation'),module:{exports:{}}});
  const svg='<svg width="16" height="16"><path d="M1 1H15V15H1Z"/></svg>';
  const native=(inside=svg,tabindex='0')=>`<main><div class="cart-totals__wrapper"><div class="summary-rewards-benefit"><app-tooltip><span class="delivery-info-tooltip" tabindex="${tabindex}"><mat-icon role="img" aria-hidden="true" data-mat-icon-name="icon-info">${inside}</mat-icon></span></app-tooltip></div></div></main>`;
  await page.setContent(native());
  assert.equal(await page.getByRole('main').getByRole('img',{name:'service-item-title-tooltip',exact:true}).count(),0);
  assert.equal(await prove(page,{market:'CL',store:'BASE_STORE'}),1);
  assert.equal(await prove(page,{market:'CL',store:'EPP'}),1);
  for(const html of ['<main></main>',native(''),native('<svg width="0" height="0"><path d="M1 1H15V15Z"/></svg>'),native(svg,'-1'),'<main>'+svg+'</main>']){
   await page.setContent(html);await assert.rejects(prove(page,{market:'CL',store:'BASE_STORE'}));
   await assert.rejects(prove(page,{market:'CL',store:'EPP'}));
  }
  await page.setContent(native());await assert.rejects(prove(page,{market:'CL',store:'UNKNOWN'}));await assert.rejects(prove(page,{market:'CO',store:'BASE_STORE'}));
 }finally{await browser.close();}
});
