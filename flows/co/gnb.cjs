const cdpTrace=require('../../utils/dstCdpTrace.cjs');
const {chromium,expect,test}=require('@playwright/test');
const {connectPreqa2Browser}=require('../../utils/preqa2Browser.cjs');
async function proveCoGnbNavigation(page){
 const origin='https://p6-pre-qa2.samsung.com';
 const response=await page.goto(origin+'/co/',{waitUntil:'domcontentloaded',timeout:60000});
 if(!response?.ok())throw Error('CO_PREQA_GNB_HOME_UNAVAILABLE');
 await expect(page).toHaveURL(origin+'/co/');
 const nav=page.getByRole('navigation',{name:'main navigation',exact:true});
 await expect(nav).toBeVisible();
 const link=nav.getByRole('list',{name:'main menu',exact:true}).getByRole('link',{name:'Celulares y Tablets',exact:true});
 await expect(link).toBeVisible();await expect(link).toHaveAttribute('href','/co/smartphones/all-smartphones/');
 await link.hover();
 const catalogLink=page.locator('a.nv00-gnb-v5__l2-menu-link[href="/co/smartphones/all-smartphones/"]').filter({visible:true,hasText:/Todos los Celulares Galaxy/i});
 await expect(catalogLink).toHaveCount(1);await expect(catalogLink).toBeVisible();
 await catalogLink.click();
 // GNB v5 renders the L2 menu outside nav; the top-level item alone may
 // open the menu. Follow its unique visible catalog link, then prove BC UI.
 await expect(page).toHaveURL(origin+'/co/smartphones/all-smartphones/',{timeout:60000});
 await expect(page.getByRole('heading',{name:'Celulares Samsung Galaxy',exact:true,level:1})).toBeVisible();
 await expect(page.getByText('Filtros',{exact:true}).filter({visible:true})).toBeVisible();
 const sort=page.getByRole('button',{name:/^Ordenar\b/i}).and(page.locator('button.pd21-sort__opener')).filter({visible:true});
 await expect(sort).toHaveCount(1);await expect(sort).toBeVisible();
 return{source:'PreQA2 native CO GNB v5',startPath:'/co/',gnbHref:'/co/smartphones/all-smartphones/',nativeGnbClick:true,bcDestinationProven:true,bcHeadingAndControlsProven:true,cartMutation:false};
}
async function validateCoPreQaGnb(config,{connect=()=>connectPreqa2Browser({chromium,launchIfMissing:false}),prove=proveCoGnbNavigation,step=(label,run)=>test.step(label,run),testInfo,startTrace=context=>cdpTrace.startDstCdpTrace(context,testInfo)}={}){
 if(config.environment!=='S2'||config.market&&config.market!=='CO')throw Error('CO_PREQA_GNB_S2_REQUIRED');
 let browser,page,finishTrace,businessError;
 try{browser=await connect();const context=browser.contexts()[0];if(!context)throw Error('CO_PREQA_CONTEXT_REQUIRED');finishTrace=await startTrace(context);page=await context.newPage();await page.bringToFront();return await step('Prove native CO GNB navigation to its BC page',()=>prove(page));}
 catch(error){businessError=error;throw error;}
 finally{
  let traceError;try{await finishTrace?.();}catch(error){traceError=error;}
  await page?.close().catch(()=>{});await browser?.close().catch(()=>{});
  if(traceError&&!businessError)throw traceError;
  if(traceError&&businessError&&testInfo)await testInfo.attach('CDP trace finalization error',{body:JSON.stringify({code:traceError.code||traceError.name}),contentType:'application/json'}).catch(()=>{});
 }
}
module.exports={proveCoGnbNavigation,validateCoPreQaGnb};