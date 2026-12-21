import desktopViewport from '../../../../../utils/desktopViewport.cjs';
import { verifyCoTradeUp } from '../../../../../flows/co/tradeUp';
import coQstSavedSelection from '../../../../../utils/coQstSavedSelection.cjs';
import {checkMobileCheckout} from '../../../../../flows/smb/qstMobileCheckout';
import { coStickyIdentity, checkCoGuestSticky } from '../../../../../flows/co/guestSticky';
import {selectDstSavedAddress as selectCoSavedAddress,dstShippingFixture as coNewShippingFixture} from '../../../../../flows/smb/dstAddressJourney';
import {observeCart,summary as validateNativeSummary} from '../../../../../flows/smb/dstQuickWinAssertions';
import {runCoGuestRewards} from '../../../../../flows/co/guestRewards';
import { verifyDstGuestIdentity } from '../../../../../flows/smb/dstGuestRewards';
import pilotSafety from '../../../../../utils/dstPilot.cjs';
import coRewardsOrder from '../../../../../flows/co/coRewardsOrder.cjs';
import rewardsAttempts from '../../../../../utils/rewardsOrderAttempt.cjs';
import {runDstAddressJourney} from '../../../../../flows/smb/dstAddressJourney';
import addressContracts from '../../../../../utils/dstAddressContracts.cjs';
import {runDstSaveAddresses} from '../../../../../flows/smb/dstSaveAddresses';
import companyContact from '../../../../../flows/smb/coCompanyContact.cjs';
import { validateDstBackOfficeSearch } from '../../../../../flows/smb/dstBackOfficeSearch';
import { runCompleteQuantity } from '../../../../../flows/smb/dstCartQuantity';
import rewardsPayment from '../../../../../flows/smb/rewardsPayment.cjs';
import {enterCoShippingBilling} from '../../../../../flows/smb/dstCoAddresses';
import cartUiAssertions from '../../../../../flows/smb/cartUi.cjs';
import coCarePdpJourney from '../../../../../flows/co/carePdpJourney.cjs';
import tooltipBusiness from "../../../../../utils/eppBusinessAssertions.cjs";
import coSearch from "../../../../../flows/co/searchFacets.cjs";
import { test as base, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import HomePage from "../../../../../pages/HomePage";
import coConfigModule from "../../../../../config/markets/co";
import evidenceContext from "../../../../../reporting/evidence/evidenceContext";
import coEvidenceMetadata from "../../../../../utils/qstCoEvidenceMetadata";
import coAuthStateModule from "../../../../../utils/coAuthState";
import MarketPaymentPage from "../../../../../pages/MarketPaymentPage";
import GuestOrderTrackingPage from "../../../../../pages/GuestOrderTrackingPage";
import MailinatorPage from "../../../../../pages/MailinatorPage";
import coTestCard from "../../../../../utils/coTestCard.js";
import destructiveGuards from "../../../../../utils/destructiveGuards.js";
import { addConfiguredProductToCoCart, bootstrapCoStorefront } from "./coQstFlows";
import cartPresentation from "../../../../../flows/smb/cartPresentation";
import authStateModule from "../../../../../utils/authState";
import coTrackingPrerequisite from "../../../../../utils/coTrackingPrerequisite.cjs";
import atomicJson from "../../../../../utils/atomicJson";
import authBrowserWindow from "../../../../../utils/authBrowserWindow.cjs";
import { addChangedVariant } from '../../../../../flows/smb/dstCatalog';
import { addProductFromPreQaBc } from "../../../../../flows/smb/preQaBcCart";
import coLogoutCart from "../../../../../flows/co/logoutCart.cjs";
import coNotificationReminder from "../../../../../flows/co/notificationReminder.cjs";
import homeLogin from '../../../../../flows/co/qstHomeLogin.cjs';
import { verifyCoHomeLogin } from '../../../../../flows/co/qstHomeLogin.js';
import coShippingReadiness from "../../../../../flows/co/shippingReadiness.cjs";
import coDeliveryTransition from "../../../../../flows/co/deliveryTransition.cjs";

const test = base.extend({
  qstBusinessScenario: [async ({}, use, testInfo) => {
    const samId = testInfo.title.match(/SAM-\d+/)?.[0];
    const businessTitle = testInfo.title.includes(" - ")
      ? testInfo.title.split(" - ").slice(1).join(" - ")
      : "Execute and validate CO QST business scenario";
    await base.step(`${samId ? `${samId} · ` : ""}${businessTitle}`, async () => {
      await use();
    });
  }, { auto: true }],
});

// These worker options apply only to the isolated interactive login command.
if (process.env.CO_QST_HOME_LOGIN && process.env.CO_QST_TARGET_IDS === 'SAM-24873') {
  test.use({ trace: 'off', screenshot: 'off', video: 'off' });
}

const {getCoQstConfig}=coConfigModule;
const {recordBusinessEvidence}=evidenceContext;
const {getCoQstEvidenceMetadata}=coEvidenceMetadata;
const {CO_AUTH_STATE_PATH,getCoAuthState,hasCoAuthState}=coAuthStateModule;
const {getCoTestCard}=coTestCard;
const {requirePaymentSubmitOptIn}=destructiveGuards;
const {validateCartItemPresentation,inspectAvailableServices}=cartPresentation;
const {createAuthState}=authStateModule;
const productCases=new Set(["SAM-24880","SAM-24882","SAM-24883","SAM-24886","SAM-24892","SAM-24893","SAM-24896","SAM-24898","SAM-24899","SAM-24900","SAM-24901","SAM-24902","SAM-24903","SAM-24904","SAM-24905","SAM-24909","SAM-24910","SAM-24911","SAM-24912","SAM-24915","SAM-24919","SAM-24920","SAM-24925"]);
function evidence(info,id){recordBusinessEvidence(info,getCoQstEvidenceMetadata(id));}
async function home(page,cfg){await bootstrapCoStorefront(page,cfg);await page.goto(cfg.baseUrl.href,{waitUntil:"domcontentloaded"});await expect(page.getByRole("button",{name:"My Profile",exact:true})).toBeVisible({timeout:60000});}
async function authenticatedPage(browser,cfg,{desktopProfile=false}={}){
  test.skip(!hasCoAuthState(),"CO authenticated state is required.");
  const headed=test.info().project.use.headless===false;
  const context=await browser.newContext({
    storageState:CO_AUTH_STATE_PATH,
    ...(desktopProfile?{viewport:headed?null:{width:1920,height:1080},...(headed?{deviceScaleFactor:undefined}:{})}:{}),
  });
  const auth=getCoAuthState();
  let page;
  if(desktopProfile){
    // The normal newPage guard validates auth immediately. Prepare the native
    // window first, then perform that same validation explicitly before reuse.
    page=await context.newPage();
    if(headed) await authBrowserWindow.prepareAuthBrowserWindow(page);
    await auth.applyAuthSessionStorage(context);
    await auth.validateAuthenticatedSession(page);
    await page.keyboard.press("Escape");
  } else {
    await auth.applyAuthSessionStorage(context);
    page=await context.newPage();
  }
  await coNotificationReminder.installCoNotificationReminder(page);
  await home(page,cfg);
  await page.keyboard.press("Escape");
  await page.mouse.move(0,0);
  return {context,page};
}
async function cart(page,cfg){const c=await addConfiguredProductToCoCart(page,cfg);await c.validateProductInCart();return c;}
async function clearCoCartForPayment(page,cfg){
  await page.goto(cfg.cartUrl.href,{waitUntil:"domcontentloaded",timeout:60000});
  const main=page.getByRole("main");
  const remove=main.getByRole("button",{name:/^Remove$|^Eliminar$/i});
  const empty=main.getByText(/carrito.*vac[ií]o|no hay productos/i).first();
  await Promise.race([
    remove.first().waitFor({state:"visible",timeout:60000}),
    empty.waitFor({state:"visible",timeout:60000}),
  ]);
  for(let removed=0;removed<20;removed++){
    const count=await remove.count();
    if(!count){
      await expect(empty).toBeVisible({timeout:30000});
      return;
    }
    await remove.first().click();
    const confirmation=page.getByRole("dialog").or(page.getByRole("alertdialog"))
      .filter({hasText:/Eliminar/i});
    await expect(confirmation).toBeVisible({timeout:30000});
    const overlay=page.locator('#ins-frameless-overlay[close-on-click="true"]:visible');
    if(await overlay.isVisible().catch(()=>false)){
      await overlay.click({position:{x:1,y:1},timeout:5000});
      await expect(overlay).toBeHidden({timeout:10000});
    }
    await confirmation.getByRole("button",{name:/^S[ií],?\s*eliminar$/i}).click();
    await expect(remove).toHaveCount(count-1,{timeout:30000});
  }
  throw new Error("CO payment cart cleanup exceeded the 20-row safety limit.");
}
async function coGuestCheckout(page,cartPage,guestEmail=`co-qst-${Date.now()}@mailinator.com`){
  try {
    await cartPage.proceedToCheckout();
  } catch (error) {
    if (!/\/co\/cart(?:\?|$)/i.test(page.url())) throw error;
    await page.reload({waitUntil:"domcontentloaded"});
    await cartPage.proceedToCheckout();
  }
  const email=page.getByPlaceholder(/Escribe tu correo electr[oó]nico para tramitar el pedido/i);
  await expect(email).toBeVisible({timeout:30000});
  await email.fill(guestEmail);
  await page.getByRole("button",{name:"Continuar como invitado",exact:true}).click();
  try {
    await expect(page).toHaveURL(/\/co\/checkout\/one(?:\?|$)/i,{timeout:30000});
  } catch (error) {
    if (!/\/co\/guestlogin\/checkout(?:\?|$)/i.test(page.url())) throw error;
    await page.reload({waitUntil:"domcontentloaded"});
    await email.fill(guestEmail);
    await page.getByRole("button",{name:"Continuar como invitado",exact:true}).click();
    await expect(page).toHaveURL(/\/co\/checkout\/one(?:\?|$)/i,{timeout:30000});
  }
}
async function fillCoGuestContact(page,{recoverStalledTransition=false,guestEmail,purchaseCompany=false}={}){
  await coNotificationReminder.installCoNotificationReminder(page);
  const firstName=page.getByRole("textbox",{name:"firstName",exact:true});
  await expect(firstName).toBeVisible({timeout:60000});
  if(guestEmail){
    const contactEmail=page.locator('input[name="email"]');
    await expect(contactEmail).toBeVisible();
    await contactEmail.fill(guestEmail);
    await expect(contactEmail).toHaveValue(guestEmail);
  }
  const reminder=page.getByRole("dialog").filter({hasText:/¡Listo!/i});
  const dismissReminder=async()=>{
    if(await reminder.isVisible().catch(()=>false))await reminder.getByText(/¡Listo!/i).click();
  };
  await dismissReminder();
  await firstName.fill("Cliente");
  await page.getByRole("textbox",{name:"lastName",exact:true}).fill("Prueba");
  await page.getByRole("textbox",{name:"phone",exact:true}).fill("3001234567");
  await dismissReminder();
  const documentType=page.locator('mat-select[name="identificationType"]');
  await documentType.click({timeout:5000}).catch(async(error)=>{
    if(!(await reminder.isVisible().catch(()=>false)))throw error;
    await dismissReminder();
    await documentType.click();
  });
  const passport=page.getByRole('listbox').getByRole('option',{name:/Pasaporte/i});
  await expect(passport).toHaveCount(1);
  await coClick(page,passport,{timeout:15000});
  await expect(documentType).toContainText(/Pasaporte/i);
  await page.getByRole("textbox",{name:"vatNumber",exact:true}).fill("AB1234567");
  const naturalPerson=page.getByRole("checkbox",{name:"Persona Natural",exact:true});
  const purchaseCompanyControl=page.locator('input[name="purchaseCompany"]');
  if(purchaseCompany){
    await companyContact.fillCoCompanyContact(page);
    for(const [name,value] of [["firstName","Cliente"],["lastName","Prueba"],["phone","3001234567"],["vatNumber","AB1234567"]]) await expect(page.locator(`input[name="${name}"]`)).toHaveValue(value);
    await expect(page.locator('input[name="email"]')).toHaveValue(/^[^\s@]+@[^\s@]+\.[^\s@]+$/);
  }else if(await naturalPerson.isVisible().catch(()=>false)){
    await naturalPerson.check();
    await purchaseCompanyControl.check();
    await page.getByRole("textbox",{name:"companyEmail",exact:true}).fill("co-qst-company@mailinator.com");
    await page.getByRole("textbox",{name:"companyName",exact:true}).fill("QA Automation");
    await page.getByRole("textbox",{name:"companyId",exact:true}).fill("9001234567");
    await page.getByRole("textbox",{name:"companyPhone",exact:true}).fill("3001234567");
  }else{
    await expect(purchaseCompanyControl).toBeVisible();
    await purchaseCompanyControl.uncheck();
    await expect(purchaseCompanyControl).not.toBeChecked();
  }
  const next=page.getByRole("button",{name:/Continuar con el m[eé]todo de env[ií]o/i});
  await expect(next).toBeEnabled();
  await next.click();
  if(recoverStalledTransition){
    const advanced=await page.waitForURL(/CHECKOUT_STEP_DELIVERY/i,{timeout:20000}).then(()=>true).catch(()=>false);
    if(!advanced){
      console.log(`[co-qst] Contact Info remained pending after submit; reloading checkout once (${page.url()}).`);
      await page.reload({waitUntil:"domcontentloaded",timeout:60000});
      if(/CHECKOUT_STEP_CONTACT_INFO/i.test(page.url())){
        await fillCoGuestContact(page,{guestEmail,purchaseCompany});
        return;
      }
    }
  }
  await expect(page).toHaveURL(/CHECKOUT_STEP_DELIVERY/i,{timeout:60000});
}
async function coRegisteredDelivery(browser,{isolated=false,observePage}={}){
  const cfg=getCoQstConfig();
  const {context,page}=await authenticatedPage(browser,cfg);
  try{
    if(observePage)await observePage(page,cfg);
    const c=await addConfiguredProductToCoCart(page,{...cfg,setupUrl:null});
    await c.validateProductInCart();
    await page.getByRole("button",{name:/^Continuar con la compra$/i}).click();
    await expect(page).toHaveURL(/\/co\/checkout\/one/i,{timeout:60000});
    if(/CHECKOUT_STEP_CONTACT_INFO/i.test(page.url()))await fillCoGuestContact(page,{recoverStalledTransition:true});
    const delivery=page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"]');
    await expect(delivery).toBeVisible({timeout:60000});
    return {context,page,delivery};
  }catch(error){await context.close();throw error;}
}
async function coDismissReminder(page){
  await coNotificationReminder.dismissCoNotificationReminder(page);
}
async function coClick(page,locator,{timeout=3000}={}){
  await expect(locator).toBeEnabled({timeout:30000});
  for(let n=0;n<4;n++){
    await coDismissReminder(page);
    try{await locator.click({timeout});return;}
    catch(error){if(!/intercepts pointer events/i.test(String(error)))throw error;}
  }
  throw new Error("Checkout reminder repeatedly blocked the address control.");
}
async function coSelectAddressMode(page,delivery,kind,mode){
  const radio=delivery.locator(`input[name="addressOption${kind}"][value="${mode}"]`);
  await expect(radio).toBeVisible({timeout:30000});
  if(!await radio.isChecked()){
    const label=radio.locator('xpath=ancestor::mat-radio-button[1]');
    await coClick(page,label.getByText(mode==="NEW_ADDRESS"?/Nueva direcci[oó]n/i:/Direcci[oó]n guardada/i));
  }
  await expect(radio).toBeChecked();
}
async function coSelectOption(page,delivery,name,option){
  await coClick(page,delivery.locator(`mat-select[name="${name}"]`));
  await coClick(page,page.getByRole("option",{name:option,exact:true}));
}
async function coFillNewShipping(page,delivery,secondaryNumber="113-43"){
  const department=delivery.locator('mat-select[name="regionIso"]');
  await coShippingReadiness.waitForCoShippingForm(delivery);
  if(!await department.isVisible()){
    try{await coSelectAddressMode(page,delivery,"Shipping","NEW_ADDRESS");}
    catch(error){if(!await department.isVisible())throw error;}
  }
  await expect(department).toBeVisible({timeout:30000});
  for(const [field,option] of [["regionIso","Bogota, D.C."],["town","BOGOTA, D.C."],["line2_a","Carrera"],["line1","Oficina"]]){
    await coSelectOption(page,delivery,field,option);
  }
  await delivery.locator('input[name="line2_b"]').fill("7");
  await delivery.locator('input[name="line2_c"]').fill(secondaryNumber);
  await delivery.locator('input[name="line2_d"]').fill("Usaquen");
  await delivery.locator('input[name="apartment"]').fill("607");
}
async function coFillNewBilling(page,delivery,secondaryNumber="113-43"){
  await coDismissReminder(page);
  await delivery.locator('input[name="sameAsShipping"]').uncheck();
  const newBillingMode=delivery.locator('input[name="addressOptionBilling"][value="NEW_ADDRESS"]');
  if(await newBillingMode.isEnabled().catch(()=>false)){
    await coSelectAddressMode(page,delivery,"Billing","NEW_ADDRESS");
  }else{
    await expect(delivery.locator('mat-select[name="departmentBilling"]')).toBeVisible();
  }
  await coSelectOption(page,delivery,"departmentBilling","Bogota, D.C.");
  await coSelectOption(page,delivery,"municipalityBilling","BOGOTA, D.C.");
  await delivery.locator('input[name="line1"]').fill(`Carrera 7 #${secondaryNumber}, Oficina 607, Usaquen`);
}
async function coAdvanceDeliveryToPayment(page,delivery,continueButton){
  await coDeliveryTransition.advanceCoDeliveryToPayment(page,delivery,continueButton,{click:coClick});
}
async function coContinueToPayment(page,delivery,{allHomeGroups=false}={}){
  for(const field of ["termsAndCondition","termsAndCondition2"]){
    await coDismissReminder(page);
    await delivery.locator(`input[name="${field}"]`).check();
  }
  await coDismissReminder(page);
  if(allHomeGroups){
    await coQstSavedSelection.selectHomeDeliveryGroups(page,delivery,coClick);
    await coClick(page,delivery.getByRole("button",{name:/Continuar con el pago/i}));
    await expect.poll(()=>coDeliveryTransition.coPaymentPanelReady(page),{timeout:30000,message:"All native Home delivery groups must reach a usable Payment panel"}).toBe(true);
    await expect(page).toHaveURL(/CHECKOUT_STEP_PAYMENT/);
    return;
  }
  await coAdvanceDeliveryToPayment(page,delivery,delivery.getByRole("button",{name:/Continuar con el pago/i}));
}
async function coSelectSavedAddress(page,delivery,kind){
  const savedMode=delivery.locator(`input[name="addressOption${kind}"]:not([value="NEW_ADDRESS"])`).first();
  await expect(savedMode,"A saved CO address must be available.").toBeVisible({timeout:30000});
  if(!await savedMode.isChecked()){
    await coClick(page,savedMode.locator('xpath=ancestor::mat-radio-button[1]').getByText(/Direcci[oó]n guardada/i));
  }
  await expect(savedMode).toBeChecked();
  const savedOptions=delivery.locator(`input[name*="${kind.toLowerCase()}"]:checked`).filter({visible:true});
  await expect(delivery.getByText(/Carrera|Calle|Bogot[aá]/i).filter({visible:true}).first(),
    "The selected saved address must render in checkout.").toBeVisible({timeout:30000});
  return savedOptions;
}
test.describe("CO QST - Base Store official P1",()=>{test.describe.configure({timeout:420000});
test("CO historical desktop UI regression @qst @co @base-store @safe - Desktop view",async({page},i)=>{recordBusinessEvidence(i,{market:"CO",suite:"QST",official:false,historicalReference:"SAM-24806",feature:"Desktop UI regression"});const c=getCoQstConfig();await home(page,c);const h=new HomePage(page,{setupUrl:null,homeUrl:c.baseUrl.href,footerHeadingPattern:/Tienda|Shop|Samsung/i});const a=await h.validateHomepageAttributes();expect(a.headerVisible).toBe(true);expect(a.footerVisible).toBe(true);expect(await page.locator("img").count()).toBeGreaterThan(0);});
test("SAM-24873 @qst @co @base-store @registered - Login Home page", async ({ browser }, i) => {
  const cfg = getCoQstConfig();
  const metadata = getCoQstEvidenceMetadata('SAM-24873');
  const interactive = homeLogin.interactiveHomeLogin(cfg, i);
  recordBusinessEvidence(i, { ...metadata, loginMode: interactive ? 'interactive' : 'restored-session' });
  if (interactive) {
    const proof = await verifyCoHomeLogin(browser, cfg);
    recordBusinessEvidence(i, { ...metadata, loginMode: 'interactive', ...proof });
    return;
  }
  const { context, page } = await authenticatedPage(browser, cfg, { desktopProfile: true });
  try {
    await test.step("Open the desktop profile menu and prove authenticated logout", async () => {
      await getCoAuthState().validateCurrentPageAuthenticated(page);
    });
  } finally { await context.close(); }
});
test("SAM-24874 @qst @co @base-store @registered - Validate My account menu",async({browser},i)=>{
  evidence(i,"SAM-24874");
  const {context,page}=await authenticatedPage(browser,getCoQstConfig(),{desktopProfile:true});
  try {
    await test.step("Open the authenticated desktop account menu and validate all four actions",async()=>{
      await getCoAuthState().validateCurrentPageAuthenticated(page);
      const menu=page.locator('[role="menu"].profile-menu').filter({visible:true});
      const profile=page.getByRole("button",{name:"My Profile",exact:true});
      // Dismissing the opt-in reminder can move the pointer off the hover menu.
      // Reopen it and verify the complete set of actions in the same menu.
      await expect(async()=>{
        if(!await menu.isVisible())await profile.hover({timeout:5000});
        await expect(menu).toBeVisible({timeout:2500});
        for(const action of [/My page|Mi p[aá]gina/i,/My Orders|Mis pedidos/i,/Wishlist|Lista de deseos/i,/Cerrar Sesi[oó]n/i]) {
          await expect(menu.getByText(action).first()).toBeVisible({timeout:2500});
        }
      }).toPass({timeout:30000});
    });
  } finally {await context.close();}
});

test("SAM-24879 @qst @co @base-store @safe - Facets Filter on PLP",async({},i)=>{
  evidence(i,"SAM-24879");
  await coSearch.withSearchTab(async tab => {
    const current = () => tab.read(coSearch.listing);
    let initial;
    await test.step("Search for refrigerador with the CO PreQA magnifier and verify the unfiltered listing", async () => {
      await coSearch.search(tab);
      await expect.poll(current, { timeout: 60000 }).toMatchObject({ left: true, checked: false });
      initial = await current();
      expect(initial.count).toBeGreaterThan(1);
      await i.attach("co-plp-unfiltered", { body: await tab.screenshot(), contentType: "image/png" });
    });
    await test.step("Apply the left capacity facet and verify every matching product", async () => {
      await coSearch.filter(tab);
      await expect.poll(async () => (await current())?.count, { timeout: 60000 }).toBeLessThan(initial.count);
      const filteredCount = (await current()).count;
      expect(filteredCount).toBeGreaterThan(0);
      await expect.poll(current, { timeout: 30000 }).toMatchObject({
        checked: true, capacity: initial.capacity, count: filteredCount,
        capacities: Array(filteredCount).fill(initial.capacity),
      });
      const proof = { source: "PreQA CO search PLP", query: "refrigerador", capacity: initial.capacity,
        initialCount: initial.count, filteredCount };
      recordBusinessEvidence(i, proof);
      await i.attach("co-plp-filtered", { body: await tab.screenshot(), contentType: "image/png" });
      await i.attach("co-filter-counts", { body: JSON.stringify(proof), contentType: "application/json" });
    });
  });
});
async function runCanonicalCase(id,page,info){evidence(info,id);const cfg=getCoQstConfig();
if(id==="SAM-24920"){test.setTimeout(600000);await validateDstBackOfficeSearch(page,info,{market:"CO",id,suite:"QST"});return;}
if(id==="SAM-24912"){
  test.setTimeout(600000);
  requirePaymentSubmitOptIn();
  const hold=require('../../../../../utils/qstSubmissionHold.cjs').submissionHold('CO',cfg.environment,id);
  test.skip(hold.hasRetainedCo22Attempt(), 'BLOCKED: CO S2 SAM-24912 response lost in CO #22. Reconcile the retained attempt before a new submission.');
  hold.assertClear();
  test.skip(!hasCoAuthState(),"CO authenticated state is required for SAM-24912.");
  const auth=getCoAuthState();
  await auth.installPersistedBrowserState(page.context(),page);
  try{
    await auth.validateAuthenticatedSession(page);
  }catch(error){
    if(!/storefront did not render its profile control/i.test(String(error)))throw error;
    await page.reload({waitUntil:"domcontentloaded",timeout:60000});
    await auth.validateAuthenticatedSession(page);
  }
  await page.keyboard.press("Escape");

  await clearCoCartForPayment(page,cfg);
  const registeredCart=await cart(page,cfg);
  await expect(page.getByText(/Tienes\s+1\s+Producto\(s\)\s+en\s+tu\s+carrito/i)).toBeVisible({timeout:30000});
  await expect(page.getByRole("textbox",{name:"Quantity",exact:true})).toHaveValue("1");
  await registeredCart.proceedToAuthenticatedCheckout();
  await page.waitForURL(/CHECKOUT_STEP_(CONTACT_INFO|DELIVERY)/,{waitUntil:"domcontentloaded",timeout:60000});

  if(/CHECKOUT_STEP_CONTACT_INFO/.test(page.url())){
    await fillCoGuestContact(page);
  }

  await expect(page).toHaveURL(/CHECKOUT_STEP_DELIVERY/i,{timeout:60000});
  const termsConsent=page.getByText(/Acepto los T[eé]rminos\s*&\s*Condiciones vigentes/i)
    .filter({visible:true}).first();
  await expect(termsConsent).toBeVisible({timeout:30000});
  await termsConsent.click();

  const dataConsent=page.getByText(/Autorizo a SAMSUNG ELECTRONICS COLOMBIA/i)
    .filter({visible:true}).first();
  await expect(dataConsent).toBeVisible({timeout:30000});
  await dataConsent.click();

  const continueToPayment=page.getByRole("button",{
    name:/Continuar con (?:el pago|los m[eé]todos de pago)/i
  }).filter({visible:true}).first();
  const delivery=page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"]');
  await coAdvanceDeliveryToPayment(page,delivery,continueToPayment);
  const payment=new MarketPaymentPage(page,{market:"CO"});
  const card=getCoTestCard();
  await payment.selectCreditCard();
  await payment.fillCardData(card);
  await payment.validateCreditCardReady(card);
  hold.begin();
  const result=await payment.placeOrderAndCapture({orderResponsePathPattern:/\/users\/[^/]+\/orders(?:\/|$)/i});
  expect(result.orderCode).toMatch(/^CO\d{6}-\d{8}(?:_\d+)?$/i);
  await expect(page).toHaveURL(/confirmation|confirmacion|order-confirmation|checkout\/order|success/i,{timeout:90000});
  await expect(page.getByText(new RegExp(result.orderCode.split("_")[0])).filter({visible:true}).first()).toBeVisible({timeout:90000});
  hold.confirmed(result.orderCode);
  console.log("CO_QST_REGISTERED_ORDER",JSON.stringify({orderCode:result.orderCode,paymentMode:"co-mercadoCC",outcome:result.outcome}));
  return;
}
if(id==="SAM-24892"){
  if(cfg.environment!=="S2")throw Error('CO_CARE_APPROVED_MASS_REQUIRED_FOR_ENVIRONMENT: supplied A34/plan fixture is approved for S2 only.');
  const approved=getCoQstConfig({...process.env,CO_QST_SKU:'SM-A346MLVELTC',CO_QST_PDP_URL:new URL('/co/p/SM-A346MLVELTC',cfg.baseUrl).href});
  const careConfig={...approved,scPlusPlanSku:'P-GT-NCXCS0HV'};
  const proof=await coCarePdpJourney.runCoCarePdpCartJourney(page.context().browser(),careConfig,{addProduct:isolated=>cart(isolated,approved)});
  recordBusinessEvidence(info,{market:'CO',suite:'QST',zephyrId:id,serviceCartProof:proof,officialOriginProven:false,operatorApprovedEquivalence:true,formalHomologation:false});
  return;
}
if(id==="SAM-24893"){
  const proof=await verifyCoTradeUp(page,cfg,info,cart);
  recordBusinessEvidence(info,{market:'CO',suite:'QST',zephyrId:id,serviceCartProof:proof});
  return;
}
const c=await cart(page,cfg);
if(id==="SAM-24882"){await test.step("Prove all seven official CO Cart UI clauses",()=>cartUiAssertions.cartUi(page,c,{market:"CO",store:"BASE_STORE"}));await c.validateCartPage();await validateCartItemPresentation(page,{sku:cfg.sku,currencyPattern:/\$\s*[\d.,]+/});await c.validateOrderSummary();await inspectAvailableServices(page);await c.validateCartFooter();return;}
if(id==="SAM-24883"){await test.step("Prove native quantity increase/decrease, acknowledged deletion and persisted empty cart",()=>runCompleteQuantity(page,c,cfg,{market:"CO",store:"BASE_STORE"}));return;}

if(id==="SAM-24898"){await coGuestCheckout(page,c);return;}

if(id==="SAM-24900"){await coGuestCheckout(page,c);await fillCoGuestContact(page,{purchaseCompany:true});return;}
if(id==="SAM-24905"){
  await coGuestCheckout(page,c);
  await fillCoGuestContact(page);
  await page.reload({waitUntil:"domcontentloaded"});
  await expect(page).toHaveURL(/CHECKOUT_STEP_DELIVERY/i,{timeout:30000});
  const delivery=page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"]');
  await expect(delivery).toBeVisible({timeout:60000});
  await expect(delivery.getByText("Dirección de entrega",{exact:true})).toBeVisible({timeout:60000});
  await expect(delivery.locator('mat-select[name="regionIso"]')).toBeVisible();
  await expect(delivery.locator('input[name="saveInAddressBook"]:not([disabled])')).toHaveCount(0);
  await expect(delivery.locator('input[name="saveInAddressBook"]:disabled')).toHaveCount(2);
  return;
}
if(id==="SAM-24909"){
  await coGuestCheckout(page,c);
  await fillCoGuestContact(page);
  await page.reload({waitUntil:"domcontentloaded"});
  const delivery=page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"]');
  await expect(delivery.getByText("Dirección de entrega",{exact:true})).toBeVisible({timeout:60000});
  const street=delivery.locator('input[name="line2_b"]');
  await street.fill("   ");
  const continueToPayment=delivery.getByRole("button",{name:/Continuar con el pago/i});
  await continueToPayment.click({timeout:5000}).catch(async(error)=>{
    const reminder=page.getByRole("dialog").filter({hasText:/¡Listo!/i});
    if(!(await reminder.isVisible().catch(()=>false)))throw error;
    await reminder.getByText(/^¡Listo!$/i).click();
    await continueToPayment.click();
  });
  await expect(street.locator("xpath=ancestor::mat-form-field[1]").locator("mat-error:visible").first()).toHaveText(/Por favor ingresa una direcci[oó]n v[aá]lida/i,{timeout:30000});
  await expect(page).toHaveURL(/CHECKOUT_STEP_DELIVERY/i);
  return;
}
if(id==="SAM-24911"){
  await desktopViewport.setDesktopViewport(page, {width:1440,height:720});
  const cartTop=page.getByText(/Tienes\s+\d+\s+Producto(?:\(s\)|s)?\s+en\s+tu\s+carrito/i).first();
  await expect(cartTop).toBeVisible();
  await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));
  await expect(cartTop).not.toBeInViewport();
  const backToTop=page.getByRole("button",{name:/Volver al inicio|Back to top|Volver arriba|Ir arriba|Subir/i})
    .or(page.getByRole("link",{name:/Volver al inicio|Back to top|Volver arriba|Ir arriba|Subir/i})).filter({visible:true}).first();
  try { await backToTop.waitFor({state:"visible",timeout:20000}); }
  catch(error){
    if(error.name!=="TimeoutError")throw error;
    const footer=page.getByRole("contentinfo");
    await expect(footer).toBeInViewport();
    await expect(footer).toContainText(/\S/);
    await expect(cartTop).toBeVisible();
    await expect(cartTop).not.toBeInViewport();
    if(!await backToTop.isVisible()){
      await info.attach("CO cart after scrolling",{body:await page.screenshot(),contentType:"image/png"});
      test.skip(true,"KNOWN DEFECT RT-746043: CO "+cfg.environment+" cart footer loaded, but no Back to Top control rendered after scrolling.");
    }
  }
  await expect(backToTop).toBeVisible();
  await tooltipBusiness.proveTooltipAboveBackToTop(page);
  await page.mouse.move(0,0);
  await backToTop.click();
  await expect(cartTop).toBeInViewport({timeout:30000});
  return;
}
throw new Error("CO_QST_MISSING_CANONICAL_HANDLER: "+id);
}
test("SAM-24880 @qst @co @base-store - Add product from BC Page",async({browser},i)=>{
  test.setTimeout(240000);
  evidence(i,"SAM-24880");
  const cfg=getCoQstConfig();
  if (cfg.environment === "S2" && !process.env.CO_QST_BC_URL) {
    const context = await browser.newContext({storageState:{cookies:[],origins:[]}});
    try {
      const page = await context.newPage();
      const override = process.env.CO_QST_SKU || process.env.CO_QST_PDP_URL;
      const product = override ? cfg : getCoQstConfig({...process.env, CO_QST_SKU:"SM-A556EZKMLTC"});
      const scoped = {...product, rootUrl:cfg.baseUrl, market:"CO",
        variantSku:process.env.CO_QST_VARIANT_SKU || (override ? undefined : "SM-A556ELBMLTC")};
      await test.step("Enter the S2 PDP directly and verify the starting SKU",async()=>{
        const url = tooltipBusiness.assertStoreRoute(scoped.pdpUrl,scoped,/^p\//);
        await coNotificationReminder.installCoNotificationReminder(page);
        await bootstrapCoStorefront(page,scoped);
        await page.goto(url.href,{waitUntil:"domcontentloaded"});
        await expect(page.getByRole("main").getByText(scoped.sku,{exact:true}).first()).toBeVisible({timeout:60000});
      });
      await test.step("Change colour, verify the price and add the selected variant to Cart",async()=>{
        await addChangedVariant(page,scoped,{market:"CO",store:"BASE_STORE"},true,async selected=>{
          const main = page.getByRole("main");
          const option = main.locator('.product-variant button.selected[data-modelcode="' + selected.sku + '"]').filter({visible:true});
          await expect(option).toHaveCount(1);
          await expect(main.getByRole("button",{name:/Agregar al (?:carrito|carro)|Añadir al carrito/i}).filter({visible:true}).first()).toBeEnabled();
          const price = main.getByRole("heading", {name:/^\$\s*[1-9]\d{0,2}(?:\.\d{3})+$/}).filter({visible:true}).first();
          await expect(price).toBeVisible({timeout:30000});
          await expect(option).toHaveAccessibleName(override || process.env.CO_QST_VARIANT_SKU ? /[a-záéíóú]{3,}/i : /^Azul(?: Hielo)?$/i);
          const colour = await option.ariaSnapshot();
          await i.attach("CO selected variant",{body:JSON.stringify({sku:selected.sku,colour,price:await price.innerText()}),contentType:"application/json"});
        });
      });
      recordBusinessEvidence(i,{campaignEnvironment:"S2",entry:"Direct native PDP",variantCartVerified:true});
    } finally { await context.close(); }
    return;
  }
  const result=await addProductFromPreQaBc({market:"co",sku:cfg.sku,
    plpPath:process.env.CO_QST_BC_URL||"/co/refrigerators/all-refrigerators/",testInfo:i});
  recordBusinessEvidence(i,{...result,campaignEnvironment:cfg.environment});
  if (!result.variantSelection) throw Error("QST_OFFICIAL_GAP: PreQA card addition alone cannot prove the required PDP colour, price and variant. Use the S2 native PDP journey.");
});

test("SAM-24882 @qst @co @base-store - Cart page UI",async({page},i)=>runCanonicalCase("SAM-24882",page,i));
test("SAM-24883 @qst @co @base-store - Increase decrease delete quantity",async({page},i)=>runCanonicalCase("SAM-24883",page,i));
test("SAM-24886 @qst @co @base-store @guest - Verify rewards text as Guest User",async({browser},info)=>{
  const cfg=getCoQstConfig(),context=await browser.newContext({storageState:{cookies:[],origins:[]},...desktopViewport.desktopOptions({width:1920,height:1080})});const prohibited=[];
  try{
    await context.route('**/*',route=>{const r=route.request(),u=new URL(r.url());if(pilotSafety.isFinancialSubmission(r.method(),r.url())||!['GET','HEAD','OPTIONS'].includes(r.method())&&/cronjobs?|backoffice|\/users\/[^/]+\/addresses(?:\/|$)/i.test(u.pathname)||r.isNavigationRequest()&&u.hostname==='account.samsung.com'){prohibited.push('financial-profile-admin-login');return route.abort('blockedbyclient');}return route.fallback();});
    const page=await context.newPage();await coNotificationReminder.installCoNotificationReminder(page);
    const proof=await runCoGuestRewards(page,cfg,info,{
      addCart:()=>cart(page,cfg),checkout:current=>coGuestCheckout(page,current),contact:()=>fillCoGuestContact(page,{recoverStalledTransition:true}),
      delivery:async()=>{const delivery=page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"]');await coFillNewShipping(page,delivery);const same=delivery.locator('input[name="sameAsShipping"]');await expect(same).toHaveCount(1);if(!await same.isChecked())await same.check();await expect(same).toBeChecked();await coContinueToPayment(page,delivery);},
    });
    expect(prohibited).toEqual([]);recordBusinessEvidence(info,{market:'CO',suite:'QST',zephyrId:'SAM-24886',...proof});
  }finally{await context.close();}
});
test("SAM-24892 @qst @co @base-store - Add SC+ from BC PDP Page",async({page},i)=>runCanonicalCase("SAM-24892",page,i));
test("SAM-24893 @qst @co @base-store - Verify trade-up cart page",async({page},i)=>runCanonicalCase("SAM-24893",page,i));
async function coCartIdentity(page,cfg){
  const url=new URL('/tokocommercewebservices/v2/co/users/current',
    'https://'+cfg.environment.toLowerCase()+'-smb-api-cdn.ecom-stg.samsung.com');
  const [response]=await Promise.all([
    page.waitForResponse(r=>r.request().method()==='GET' && r.url().split('?')[0]===url.href,{timeout:60000}),
    page.goto(cfg.cartUrl.href,{waitUntil:'domcontentloaded',timeout:60000}),
  ]);
  expect(response.status()).toBe(200);
  const {uid,email}=await response.json();
  if(!uid || uid==='anonymous' || !email || !email.includes('@'))throw Error('CO_CART_REGISTERED_IDENTITY_REQUIRED');
  return {uid:uid.trim().toLowerCase(),email:email.trim().toLowerCase()};
}

test("SAM-24896 @qst @co @base-store @registered - Cart cleared when Reg user logs out",async({browser},i)=>{
  evidence(i,"SAM-24896");
  const cfg=getCoQstConfig();
  const suffix=cfg.environment.toLowerCase();
  getCoAuthState().requireAuthState();
  const statePath=path.resolve(`playwright/.auth/co-${suffix}-second-user.json`);
  const sessionPath=path.resolve(`playwright/.auth/co-${suffix}-second-session-storage.json`);
  test.skip(!fs.existsSync(statePath)||!fs.existsSync(sessionPath),"A dedicated CO second-account session is required for the logout test.");
  const secondAuth=createAuthState({
    authStatePath:statePath,
    sessionStoragePath:sessionPath,
    hostname:cfg.baseUrl.hostname,
    setupUrl:cfg.setupUrl?.href||null,
    validationUrl:cfg.baseUrl.href,
    label:`${cfg.environment} CO second account`,
    refreshInstruction:"Refresh CO_AUTH_SLOT=second before running SAM-24896.",
    profileMenuTrigger:"hover",
    profileMenuOpenAttempts:cfg.environment==="S1"?2:1,
    logoutTextName:/Cerrar Sesi[oó]n/i,
    authenticatedMenuSelector:'[role="menu"].profile-menu',
    profileMenuReadySelector:'[role="menu"].profile-menu',
  });
  const headed=test.info().project.use.headless===false;
  const context=await browser.newContext({storageState:statePath,viewport:headed?null:{width:1920,height:1080},...(headed?{deviceScaleFactor:undefined}:{})});
  try{
    await secondAuth.applyAuthSessionStorage(context);
    const page=await context.newPage();
    await coNotificationReminder.installCoNotificationReminder(page);
    if(headed)await authBrowserWindow.prepareAuthBrowserWindow(page);
    await secondAuth.validateAuthenticatedSession(page);
    await page.keyboard.press("Escape");
    const outgoing=await coCartIdentity(page,cfg);
    const baseline=await authenticatedPage(browser,cfg,{desktopProfile:true});
    let expected;
    try{
      expected=await coCartIdentity(baseline.page,cfg);
      expect(expected.uid!==outgoing.uid && expected.email!==outgoing.email,'CO requires two distinct QA identities').toBe(true);
      await clearCoCartForPayment(baseline.page,cfg);
    }finally{await baseline.context.close();}
    await clearCoCartForPayment(page,cfg);
    const registeredCart=await cart(page,cfg);
    await registeredCart.validateProductInCart();
    await expect(page.getByRole("textbox",{name:"Quantity",exact:true})).toHaveValue("1");
    await i.attach("co-logout-registered-cart",{body:await page.screenshot({fullPage:true}),contentType:"image/png"});
    const total=page.getByRole("heading",{name:/^Total$/i}).locator("xpath=..");
    const registeredTotal=(await total.innerText()).match(/\$\s*([\d.,]+)/)?.[1];
    expect(registeredTotal,"Registered CO cart must show a numeric total before logout.").toBeTruthy();
    expect(Number(registeredTotal.replace(/\D/g,""))).toBeGreaterThan(0);
    const logout=page.locator('[role="menu"].profile-menu').getByRole("menuitem",{name:/Cerrar Sesi[oó]n/i}).filter({visible:true}).first();
    await secondAuth.validateCurrentPageAuthenticated(page);
    await expect(logout).toBeVisible({timeout:30000});
    const logoutResult=await coLogoutCart.logoutCoCartAndValidateSignedOut(page,cfg,logout);
    await i.attach("co-logout-transition",{body:Buffer.from(JSON.stringify(logoutResult)),contentType:"application/json"});
    await page.keyboard.press("Escape");
    const main=page.getByRole("main");
    const emptyCart=main.getByText(/carrito.*vac[ií]o|no hay productos/i).first();
    await expect(emptyCart,"SAM-24896: cart must be cleared after registered user logout.").toBeVisible({timeout:30000});
    await expect(page.getByText(cfg.sku,{exact:true}),"The logged-out user's SKU must not remain in the cart.").toHaveCount(0);
    await expect(page.getByRole("textbox",{name:"Quantity",exact:true}),"No cart quantity control should remain after logout.").toHaveCount(0);
    recordBusinessEvidence(i,{sku:cfg.sku,registeredCartTotal:registeredTotal,cartClearedAfterLogout:true,expectedBehavior:"CART_CLEARED_AFTER_REGISTERED_USER_LOGOUT"});
    await i.attach("co-logout-empty-cart",{body:await page.screenshot({fullPage:true}),contentType:"image/png"});
    await test.step('Switch to the other verified account and match its checkout details after logout',async()=>{
      // Reuse the dedicated FIRST session after logging out SECOND. A single
      // browser context would replay SECOND's storage init script on navigation.
      const incoming=await authenticatedPage(browser,cfg,{desktopProfile:true});
      try{
        const other=incoming.page;
        const identity=await coCartIdentity(other,cfg);
        expect(identity.uid===expected.uid && identity.email===expected.email,'CO incoming QA identity changed').toBe(true);
        await expect(other.getByRole('main').getByText(/carrito.*vac[ií]o|no hay productos/i).first()).toBeVisible({timeout:30000});
        await expect(other.getByRole('textbox',{name:'Quantity',exact:true})).toHaveCount(0);
        const ownCart=await cart(other,{...cfg,setupUrl:null});
        await ownCart.proceedToAuthenticatedCheckout();
        await expect(other).toHaveURL(/CHECKOUT_STEP_CONTACT_INFO/,{timeout:60000});
        const email=other.getByRole('textbox',{name:'email',exact:true}).filter({visible:true});
        await expect(email).toBeVisible({timeout:30000});
        await expect.poll(async()=>(await email.inputValue()).trim().toLowerCase()===identity.email,
          {message:'Only the incoming registered account email may be prefilled'}).toBe(true);
        recordBusinessEvidence(i,{distinctAccounts:true,checkoutIdentityMatched:true,cartClearedAfterLogout:true});
      }finally{await incoming.context.close();}
    });
  }finally{await context.close();}
});
test("SAM-24898 @qst @co @base-store - Checkout button on cart page",async({page},i)=>runCanonicalCase("SAM-24898",page,i));
test("SAM-24899 @qst @co @base-store - Order Summary on checkout page",async({page},info)=>{
  evidence(info,'SAM-24899');const cfg=getCoQstConfig(),readback=observeCart(page,'CO',cfg.environment);
  try{
    await coNotificationReminder.installCoNotificationReminder(page);const current=await cart(page,cfg);await coGuestCheckout(page,current);
    await expect(page.getByText(/Resumen|Order Summary|Ver pedido/i).filter({visible:true}).first()).toBeVisible({timeout:60000});
    const proof=await test.step('Match the right-side Checkout prices, applied voucher and public promotion messages to native data',()=>validateNativeSummary(page,current,readback,{rightSide:true}));
    recordBusinessEvidence(info,{market:'CO',suite:'QST',zephyrId:'SAM-24899',...proof});
  }finally{readback.stop();}
});
test("SAM-24900 @qst @co @base-store - Step 1 Contact Details Section",async({page},i)=>runCanonicalCase("SAM-24900",page,i));
test("SAM-24901 @qst @co @base-store @registered - Add Edit saved new address",async({browser},i)=>{
  test.skip(process.env.ALLOW_PROFILE_WRITE!=="1","Persistent CO address edits require ALLOW_PROFILE_WRITE=1.");
  evidence(i,"SAM-24901");
  const {context,page,delivery}=await coRegisteredDelivery(browser);
  try{
    const secondaryNumber=`113-${Date.now()%10000}`;
    await coFillNewShipping(page,delivery,secondaryNumber);
    const save=delivery.locator('input[name="saveInAddressBook"]:not([disabled])').first();
    await expect(save).toBeVisible();
    await save.check();
    await expect(save).toBeChecked();
    await coFillNewBilling(page,delivery,secondaryNumber);
    await delivery.locator('input[name="saveInAddressBook"]:not([disabled])').last().check();
    await coContinueToPayment(page,delivery);
    await expect(page.getByText(secondaryNumber,{exact:false}).filter({visible:true}).first()).toBeVisible({timeout:30000});
    const edit=page.locator('.delivery-item-actions a.actions__edit').first();
    await expect(edit).toBeVisible({timeout:30000});
    await coClick(page,edit);
    await expect(page).toHaveURL(/CHECKOUT_STEP_DELIVERY/i,{timeout:30000});
    await expect(page.getByText(secondaryNumber,{exact:false}).filter({visible:true}).first()).toBeVisible({timeout:30000});
    const changedNumber=`114-${Date.now()%10000}`;
    await coFillNewShipping(page,delivery,changedNumber);
    const changedShippingSave=delivery.locator('input[name="saveInAddressBook"]:not([disabled])').first();
    await changedShippingSave.check();
    await expect(changedShippingSave).toBeChecked();
    await coFillNewBilling(page,delivery,changedNumber);
    const changedBillingSave=delivery.locator('input[name="saveInAddressBook"]:not([disabled])').last();
    await changedBillingSave.check();
    await expect(changedBillingSave).toBeChecked();
    await coContinueToPayment(page,delivery);
    const shippingSummary=page.locator('.address-details__delivery-address');
    const billingSummary=page.locator('.address-details__billing-address');
    await expect(shippingSummary).toContainText(changedNumber,{timeout:30000});
    await expect(billingSummary).toContainText(changedNumber,{timeout:30000});
    await expect(shippingSummary).not.toContainText(secondaryNumber);
    await i.attach("co-24901-updated-checkout-addresses",{body:await page.screenshot({fullPage:true}),contentType:"image/png"});
  }finally{await context.close();}
});
test("SAM-24902 @qst @co @base-store @registered - Select saved address",async({browser},i)=>{
  evidence(i,"SAM-24902");
  const {context,page,delivery}=await coRegisteredDelivery(browser);
  try{
    await coSelectSavedAddress(page,delivery,"Shipping");
    await coDismissReminder(page);
    await delivery.locator('input[name="sameAsShipping"]').uncheck();
    await coSelectSavedAddress(page,delivery,"Billing");
    await coContinueToPayment(page,delivery);
    await expect(page.getByText(/Bogot[aá]|Carrera|Calle/i).filter({visible:true}).first()).toBeVisible({timeout:30000});
  }finally{await context.close();}
});
test("SAM-24903 @qst @co @base-store @registered @profile-write - Save option for reg user",async({browser},i)=>{
  addressContracts.requireProfileWrite();
  evidence(i,"SAM-24903");
  const cfg=getCoQstConfig();let reads,context;
  try{
    const prepared=await coRegisteredDelivery(browser,{observePage:(page,current)=>{reads=addressContracts.watchAddressReads(page,current,{market:'CO',store:'BASE_STORE'});}});
    context=prepared.context;
    await test.step('Save independent Shipping and Billing records, prove both in Hybris and clean only owned records',()=>runDstSaveAddresses(prepared.page,cfg,{market:'CO',store:'BASE_STORE',id:'SAM-24903'},reads,async()=>null,{openDstDelivery:async()=>{await expect(prepared.page).toHaveURL(/CHECKOUT_STEP_DELIVERY/);}}));
    recordBusinessEvidence(i,{market:'CO',suite:'QST',zephyrId:'SAM-24903',shippingAndBillingPersisted:true,ownedAddressCleanup:true,paymentSubmitted:false});
  }finally{reads?.stop();await context?.close();}
});

test("SAM-24904 @qst @co @base-store @registered - Able to checkout with New address",async({browser},i)=>{
  evidence(i,"SAM-24904");
  const {context,page,delivery}=await coRegisteredDelivery(browser);
  try{
    const secondaryNumber=`113-${Date.now()%10000}`;
    await enterCoShippingBilling(page,delivery,{shippingNumber:secondaryNumber,billingNumber:"114-43"});
    await expect(delivery.locator('input[name="addressOptionShipping"][value="NEW_ADDRESS"]')).toBeChecked();
    await expect(delivery.locator('input[name="line2_c"]')).toHaveValue(new RegExp(`#?\\s*${secondaryNumber}$`));
    const save=delivery.locator('input[name="saveInAddressBook"]:not([disabled])').first();
    if(await save.isVisible() && await save.isChecked())await save.uncheck();
    await coContinueToPayment(page,delivery);
    await expect(page.locator('.address-details__delivery-address')).toContainText(secondaryNumber,{timeout:30000});
    await i.attach("co-24904-new-address-payment-checkpoint",{body:await page.screenshot({fullPage:true}),contentType:"image/png"});
  }finally{await context.close();}
});
test("SAM-24905 @qst @co @base-store - Save option not visible",async({page},i)=>runCanonicalCase("SAM-24905",page,i));
test("SAM-24909 @qst @co @base-store - Validate Invalid address details",async({page},i)=>runCanonicalCase("SAM-24909",page,i));
test("SAM-24910 @qst @co @base-store @registered - Validate switching delivery modes address",async({browser},info)=>{
  evidence(info,'SAM-24910');const cfg=getCoQstConfig();let context,reads;
  try{
    const prepared=await coRegisteredDelivery(browser,{observePage:(page,current)=>{reads=addressContracts.watchAddressReads(page,current,{market:'CO',store:'BASE_STORE',suite:'QST',id:'SAM-24910'});}});context=prepared.context;
    await test.step('Prove saved destination, Payment to Edit, changed native address and final persisted summary',()=>runDstAddressJourney(prepared.page,cfg,{market:'CO',store:'BASE_STORE',id:'SAM-24910',action:'switch'},reads,async()=>null,{selectDstSavedAddress:(page,reads)=>coQstSavedSelection.selectDistinctSavedAddress(page,reads,coNewShippingFixture(cfg,{market:'CO',store:'BASE_STORE'}),selectCoSavedAddress),editDstDelivery:coQstSavedSelection.editSavedDestination,continueDstPayment:(page)=>coContinueToPayment(page,page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"]'),{allHomeGroups:true}),openDstDelivery:async()=>{await expect(prepared.page).toHaveURL(/CHECKOUT_STEP_DELIVERY/);}}));
    recordBusinessEvidence(info,{market:'CO',suite:'QST',zephyrId:'SAM-24910',savedToNewRoundtripProven:true,paymentSubmitted:false});
  }finally{reads?.stop();await context?.close();}
});

test("SAM-24911 @qst @co @base-store - Verify Back to Top",async({page},i)=>{
  await test.step("Check the CO cart tooltip above Back to Top and return to the cart header",()=>runCanonicalCase("SAM-24911",page,i));
});
test("SAM-24912 @destructive @qst @co @base-store @registered - Payment using credit card with reg user",async({page},i)=>runCanonicalCase("SAM-24912",page,i));
test("SAM-24915 @qst @co @base-store @registered @payment - Payment using Rewards",async({browser},i)=>{
  test.setTimeout(600000);
  const cfg=getCoQstConfig();
  const redeem=process.env.ALLOW_REWARDS_REDEEM==='1';
  if(redeem){
    if(i.retry || cfg.environment!=='S2') throw Error('CO_REWARDS_SINGLE_S2_ATTEMPT_REQUIRED');
    rewardsAttempts.coFollowup();
  } else {
    test.skip(rewardsAttempts.confirmedAttempt('CO',cfg.environment),'BLOCKED: prior CO Rewards grant consumed. Fresh authorization required.');
  }
  evidence(i,'SAM-24915');
  let observer, prepared;
  try{
    if(redeem){
      const {page,context}=await authenticatedPage(browser,cfg);
      prepared={page,context};
      observer=coRewardsOrder.observeCheckout(page);
      if(process.env.CO_REWARDS_RESUME_AT){
        await page.goto(new URL('checkout/one?step=CHECKOUT_STEP_PAYMENT',cfg.baseUrl).href,{waitUntil:'domcontentloaded',timeout:60000});
        await expect(page.locator('[data-activestepname="CHECKOUT_STEP_PAYMENT"]')).toBeVisible({timeout:60000});
      }else{
        await page.goto(cfg.cartUrl.href,{waitUntil:'domcontentloaded',timeout:60000});
        const current=await observer.read('/users/current/carts/current?fields=FULL');
        if(current.entries?.length===0) await cart(page,{...cfg,setupUrl:null});
        else coRewardsOrder.checkCart(current,cfg.sku);
        await expect(page.getByRole('textbox',{name:'Quantity',exact:true})).toHaveValue('1');
        await page.getByRole('button',{name:/^Continuar con la compra$/i}).click();
        await expect(page).toHaveURL(/\/co\/checkout\/one/i,{timeout:60000});
        if(/CHECKOUT_STEP_CONTACT_INFO/i.test(page.url()))await fillCoGuestContact(page,{recoverStalledTransition:true});
        prepared.delivery=page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"]');
        await expect(prepared.delivery).toBeVisible({timeout:60000});
      }
    }else prepared=await coRegisteredDelivery(browser);
    const {page,delivery}=prepared;
    if(delivery)await test.step('Enter unsaved delivery details and reach CO Payment',async()=>{await enterCoShippingBilling(page,delivery);await coContinueToPayment(page,delivery);});
    if(!redeem){
      const proof=await test.step('Verify one-point form before the redemption gate',()=>rewardsPayment.prepareRewardsPayment(page,'CO'));
      recordBusinessEvidence(i,{market:'CO',suite:'QST',zephyrId:'SAM-24915',...proof});
      test.skip(true,'BLOCKED: one point prepared. ALLOW_REWARDS_REDEEM is off. No redemption or order.');
      return;
    }
    const proof=await test.step('Redeem one point, pay the remainder once and prove the new order',()=>
      coRewardsOrder.completeCoRewards({page,observer,sku:cfg.sku,payment:new MarketPaymentPage(page,{market:'CO'}),card:getCoTestCard(),info:i}));
    recordBusinessEvidence(i,{market:'CO',suite:'QST',zephyrId:'SAM-24915',...proof});
  }finally{observer?.stop();await prepared?.context.close();}
});
test("SAM-24919 @destructive @qst @co @base-store - Track Order",async({page,context},i)=>{
  test.setTimeout(900000);
  evidence(i,"SAM-24919");
  const cfg=getCoQstConfig();
  const fixturePath=path.resolve(`playwright/.auth/co-${cfg.environment.toLowerCase()}-guest-tracking.json`);
  const email=`co-qst-${Date.now()}@mailinator.com`;
  let orderNumber;
  const inbox=email.split("@")[0];
  requirePaymentSubmitOptIn();
  const guestCart=await cart(page,cfg);
  await expect(page.getByRole("textbox",{name:"Quantity",exact:true})).toHaveValue("1");
  await coGuestCheckout(page,guestCart,email);
  await fillCoGuestContact(page,{recoverStalledTransition:true,guestEmail:email});
  const delivery=page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"]');
  await expect(delivery).toBeVisible({timeout:60000});
  await coFillNewShipping(page,delivery);
  await coContinueToPayment(page,delivery);
  const payment=new MarketPaymentPage(page,{market:"CO"});
  const card=getCoTestCard();
  await payment.selectCreditCard();
  await payment.fillCardData(card);
  await payment.validateCreditCardReady(card);
  const created=await payment.placeOrderAndCapture({orderResponsePathPattern:/\/users\/[^/]+\/orders(?:\/|$)/i});
  await expect(page,"The newly submitted CO order must reach a confirmation page, not just return an order code in an API response.")
    .toHaveURL(/confirmation|confirmacion|order-confirmation|checkout\/order|success/i,{timeout:90000});
  const confirmationText=await expect.poll(async()=>{
    const text=await page.locator("body").innerText().catch(()=>"");
    return /N[uú]mero de pedido:\s*CO\d{6}-\d{8}/i.test(text)?text:null;
  },{timeout:90000,message:"CO confirmation did not hydrate its public order number."}).toBeTruthy()
    .then(()=>page.locator("body").innerText());
  orderNumber=confirmationText.match(/N[uú]mero de pedido:\s*(CO\d{6}-\d{8})/i)?.[1];
  expect(orderNumber,"CO confirmation must display the public order number used by Track Order.").toBeTruthy();
  expect(created.orderCode.startsWith(orderNumber),"The confirmation order must match the submitted checkout response.").toBe(true);
  // CO intermittently omits the email from confirmation copy; the tracking
  // lookup below verifies the actual order/email association (OTP on S2).
  i.annotations.push({type:"co-tracking-created-order",description:`Fresh guest order ${orderNumber} confirmed`});
  const confirmedIdentity=coTrackingPrerequisite.getCoTrackingPrerequisite({market:"CO",environment:cfg.environment,confirmed:true,sku:cfg.sku,orderNumber,email,inbox},cfg.environment,cfg.sku);
  expect(confirmedIdentity,"Tracking must use the order and mailbox confirmed in this execution.").toEqual({orderNumber,email,inbox});
  fs.mkdirSync(path.dirname(fixturePath),{recursive:true});
  // Investigation receipt only: the official TC never reads a previous order.
  atomicJson.writeJsonAtomically(fixturePath,{market:"CO",environment:cfg.environment,confirmed:true,sku:cfg.sku,orderNumber,email,inbox});
  recordBusinessEvidence(i,{orderCode:orderNumber,createdInThisExecution:true});
  const ordersUrl=new URL("/co/mypage/orders",cfg.baseUrl.origin).toString();
  let tracking;
  for(let attempt=1;attempt<=3;attempt++){
    if(attempt>1)await bootstrapCoStorefront(page,cfg);
    await page.goto(ordersUrl,{waitUntil:"domcontentloaded",timeout:60000}).catch(async(error)=>{
      if(attempt===3)throw error;
    });
    tracking=new GuestOrderTrackingPage(page,{market:"co",environment:cfg.environment,
      verificationMode:cfg.environment==="S1"?"order-email":"otp",
      currencyPattern:/\$\s*[\d.,]+/,productPattern:new RegExp(cfg.sku,"i")});
    if(await tracking.form.waitFor({state:"visible",timeout:20000}).then(()=>true).catch(()=>false))break;
    if(attempt===3)throw new Error("CO Track Order form did not render after three controlled navigations.");
  }
  await tracking.validateGuestTrackingForm();
  if(cfg.environment==="S1"){
    await tracking.lookupOrderByEmail(orderNumber,email);
    const result=await tracking.validateTrackedOrder(orderNumber);
    expect(result.status).toBeTruthy();
    expect(result.hasOrderSummary).toBe(true);
    expect(result.hasProduct).toBe(true);
    recordBusinessEvidence(i,{orderCode:orderNumber,trackingMode:"S1 order/email",trackingStatus:result.status,trackedInThisExecution:true});
    return;
  }
  const mailPage=await context.newPage();
  try{
    const mail=new MailinatorPage(mailPage,inbox);
    await mail.openInbox();
    for (let attempt=0;attempt<2;attempt++) {
      const baselineMessageIds=await mail.snapshotMessageIds();
      const baselineOtpCodes=await mail.snapshotOtpCodes();
      await page.bringToFront();
      const otpRequest=await tracking.requestVerificationCode(orderNumber,email,{maxAttempts:attempt?1:4,retryDelayMs:15000});
      i.annotations.push({type:"co-tracking-otp-request",description:`${otpRequest.method} ${otpRequest.status} ${otpRequest.endpoint}`});
      await mailPage.bringToFront();
      const otpEmail=await mail.waitForOtpEmail({baselineMessageIds,baselineOtpCodes,
        timeoutMs:Number(process.env.CO_QST_TRACKING_OTP_TIMEOUT_MS||process.env.MAILINATOR_EMAIL_TIMEOUT_MS||180000)});
      await page.bringToFront();
      try {
        await tracking.submitVerificationCode(otpEmail.otp,orderNumber);
        break;
      } catch (error) {
        if (attempt || error.code!=="CO_TRACKING_CONNECTION_CLOSED") throw error;
        i.annotations.push({type:"tracking-recovery",description:"CO S2 tracking connection closed. Request one fresh verification for the same confirmed order."});
        await page.goto(ordersUrl,{waitUntil:"domcontentloaded",timeout:60000});
        await tracking.validateGuestTrackingForm();
      }
    }
    const result=await tracking.validateTrackedOrder(orderNumber);
    expect(result.status).toBeTruthy();
    expect(result.hasOrderSummary).toBe(true);
    expect(result.hasProduct).toBe(true);
    recordBusinessEvidence(i,{orderCode:orderNumber,trackingMode:"S2 guest OTP",trackingStatus:result.status,trackedInThisExecution:true});
  }finally{await mailPage.close();}
});
test("SAM-24920 @qst @co @base-store - Backoffice",async({page},i)=>runCanonicalCase("SAM-24920",page,i));
test("SAM-24925 @qst @co @base-store @registered - Mobile Sticky checkout",async({browser},info)=>{
  evidence(info,'SAM-24925');
  const cfg=getCoQstConfig();
  if (coStickyIdentity(cfg.environment) === 'guest') {
    return checkCoGuestSticky(browser, info, { cart, coGuestCheckout, fillCoGuestContact });
  }
  await checkMobileCheckout(browser,info,'CO',getCoAuthState(),page=>cart(page,{...cfg,setupUrl:null}));
});
test("SAM-24914 @partial @qst @co @base-store @payment - Payment using ADDI pay",async({browser},i)=>{
  evidence(i,"SAM-24914");
  const cfg=getCoQstConfig();
  const s2=cfg.environment==='S2';
  const registered=s2?null:await coRegisteredDelivery(browser);
  const context=registered?.context || await browser.newContext({
    storageState:{cookies:[],origins:[]},serviceWorkers:'block',
    ...desktopViewport.desktopOptions({width:1440,height:900}),
  });
  try{
    const page=registered?.page || await context.newPage();
    const delivery=registered?.delivery || page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"]');
    if(s2)await test.step('Use the permitted guest checkout with one A34 and enter delivery details',async()=>{
      await verifyDstGuestIdentity(page,cfg,'CO');
      const approved=getCoQstConfig({...process.env,CO_QST_SKU:'SM-A346MLVELTC',CO_QST_PDP_URL:new URL('/co/p/SM-A346MLVELTC',cfg.baseUrl).href});
      const email=`co-qst-${Date.now()}@mailinator.com`;
      const guestCart=await cart(page,approved);
      await expect(page.getByRole('textbox',{name:'Quantity',exact:true})).toHaveValue('1');
      await coGuestCheckout(page,guestCart,email);
      await fillCoGuestContact(page,{recoverStalledTransition:true,guestEmail:email});
      await expect(delivery).toBeVisible({timeout:60000});
      await coFillNewShipping(page,delivery);
    });
    else await test.step('Complete the existing approved shipping and billing forms without saving profile data',()=>enterCoShippingBilling(page,delivery));
    const catalog=await test.step('Reach CO Payment and verify the native payment mode catalog',async()=>{
      if(getCoQstConfig().environment!=='S2'){
        await coContinueToPayment(page,delivery);
        return [];
      }
      const [response]=await Promise.all([
        page.waitForResponse(r=>r.request().method()==='GET'&&/^https:\/\/s2-smb-api-cdn\.ecom-stg\.samsung\.com\/tokocommercewebservices\/v2\/co\/users\/current\/carts\/[^/]+\/paymentmodes$/.test(r.url().split('?')[0]),{timeout:60000}),
        coContinueToPayment(page,delivery,{allHomeGroups:true})
      ]);
      expect(response.status()).toBe(200);
      const data=await response.json();
      const modes=Array.isArray(data)?data:data.paymentModes||data.paymentModeList;
      if(!Array.isArray(modes)||!modes.length||modes.some(m=>!m?.code))throw Error('CO_PAYMENT_CATALOG_UNPROVEN');
      return modes;
    });
    const payment=page.locator('[data-activestepname="CHECKOUT_STEP_PAYMENT"]');
    const addi=payment.getByRole('button',{name:/\bADDI\b|Solicita tu pr[eé]stamo inmediato/i}).filter({visible:true});
    const pse=payment.getByRole('button',{name:/Pagar con PSE/i}).filter({visible:true});
    await test.step('Distinguish the official ADDI method from the separately available PSE method',async()=>{
      await expect(payment).toBeVisible();
      await expect(addi.or(pse).first()).toBeVisible({timeout:30000});
      const proof={market:'CO',suite:'QST',zephyrId:'SAM-24914',addiOffered:await addi.count()===1,pseOffered:await pse.count()>0,paymentSubmitted:false,
        modeCodes:catalog.map(m=>m.code),addiListed:catalog.some(m=>m.code==='co-addipay')};
      recordBusinessEvidence(i,proof);
      if(!proof.addiOffered)throw Error('CO_ADDI_REQUIRED_NOT_OFFERED: official source requires ADDI; PSE availability is separate evidence and cannot substitute that method. No payment submitted.');
      await expect(addi).toBeEnabled();
      if(s2){
        expect(proof.addiListed,'The guest payment catalog must explicitly offer co-addipay').toBe(true);
        await expect(addi.getByRole('heading',{name:/Solicita tu pr[eé]stamo inmediato/i})).toBeVisible();
        if(await addi.getAttribute('aria-expanded')!=='true')await coClick(page,addi);
        await expect(addi).toHaveAttribute('aria-expanded','true');
        const panel=payment.getByRole('region',{name:/Solicita tu pr[eé]stamo inmediato/i});
        await expect(panel).toBeVisible();
        await expect(panel.getByRole('progressbar')).toHaveCount(0,{timeout:30000});
        await i.attach('CO ADDI native panel',{body:await payment.screenshot(),contentType:'image/png'});
        if (process.env.SAM_PAUSE_BEFORE_PAYMENT) await require('../../../../../utils/samRunnerPause.cjs').beforePayment(page);
        // A local, explicit new order exercises the storefront. Do not approve
        // a provider loan or infer an order from an iframe or a redirect.
        if (require('../../../../../utils/localSamOrder.cjs').runId('CO','S2','SAM-24914')) {
          requirePaymentSubmitOptIn();
          if (i.retry || new URL(page.url()).origin !== 'https://stg2.shop.samsung.com')
            throw Error('CO_ADDI_SINGLE_S2_SUBMISSION_REQUIRED');
          const { addiButton, addiRequest, manualAddi, keepResultOpen } = require('../../../../../utils/coAddiPayment.cjs');
          const pay = addiButton(panel);
          await expect(pay).toBeEnabled();
          const hold = require('../../../../../utils/qstSubmissionHold.cjs').submissionHold('CO','S2','SAM-24914');
          const manual = process.env.SAM_MANUAL_PAYMENT === 'SAM-24914';
          let response;
          if (manual) {
            response = await manualAddi(page, pay, i, hold);
          } else {
            hold.begin();
            [response] = await Promise.all([
              page.waitForResponse(r => addiRequest(r.request()), { timeout:60000 }),
              pay.click(),
            ]);
          }
          const result = await response.json().catch(()=>null);
          const code = result?.type==='submitOrderDataWsDto' && /^\d{1,4}$/.test(String(result.code)) ? String(result.code) : null;
          const known = code==='601' && result.details==='payment generic error' &&
            result.openPaymentPageInIframe===false &&
            Array.isArray(result.errorMessages) && result.errorMessages.includes('checkout.multi.paymentMethod.addPaymentDetails.paymentError');
          await i.attach('CO Addi submit outcome',{body:JSON.stringify({http:response.status(),code,known}),contentType:'application/json'});
          try {
            if (known) {
              const alert = page.getByRole('alert').filter({hasText:/paymentError|Error procesando el pago/i}).first();
              await expect(alert).toBeVisible({timeout:15000});
              await i.attach('CO Addi payment error',{body:await alert.screenshot(),contentType:'image/png'});
              throw Error('RT-806107 CO S2 co-addipay submitOrder 601 payment generic error, no iframe');
            }
            throw Error('CO ADDI submitOrder HTTP '+response.status()+' code '+(code||'unknown')+'. Provider and callback not verified.');
          } finally {
            if (manual) await keepResultOpen(page);
          }
        }
        // Campaigns retain the earlier ticket until a separate revalidation.
        test.skip(true,'BLOCKED: CO S2 co-addipay selected. Manual submitOrder 601 payment generic error, no iframe. Submission suspended pending provider revalidation. No automated order.');
      }
    });
    throw Error('QST_OFFICIAL_GAP: ADDI availability proven; provider journey, causal order confirmation and correlated callback checks remain unimplemented. No payment submitted.');
  }finally{await context?.close();}
});
});
