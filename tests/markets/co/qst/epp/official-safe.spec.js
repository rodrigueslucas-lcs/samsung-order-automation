import { test, expect } from "../../../../../utils/eppTestFixtures";
import eppConfigModule from "../../../../../config/markets/epp";
import {runEppPaymentPrerequisiteCase} from '../../../../../flows/eppPaymentPrerequisites';
import { addConfiguredEppProduct, validateEppLogin, validateEppFilters, validateEppCheckout, validateEppContact, openEppStore, validateBackToTop, validateEppCartUi } from "../../../../../flows/eppStorefront";

const { getEppConfig } = eppConfigModule;
const cfg = () => getEppConfig("CO");


function requireProductConfig(current) {
  test.skip(!current.pdpUrl || !current.sku, "CO EPP product/cart scenarios require CO_EPP_QST_PDP_URL and CO_EPP_QST_SKU when the supplied environment URL is not already a PDP.");
}

test.describe("CO QST - Official EPP", () => {
  test.describe.configure({ timeout: 420000 });

  test("SAM-24929 @qst @co @epp @safe - Facets/filter on PLP", async ({ page }, testInfo) => {
    await test.step("Select an official PLP facet and prove the changed product results", async () => {
      const current = cfg();
      await validateEppFilters(page, current);
    });
  });

  test("SAM-24930 @qst @co @epp @safe - Able to add to Cart from PDP", async ({ page }, testInfo) => {
    await test.step("Add the configured CO EPP product from PDP", async () => {
      const current = cfg();
      requireProductConfig(current);
      const cart = await addConfiguredEppProduct(page, current, { selectVariant: true, currencyPattern: /\$\s*[\d.,]+/ });
      await cart.validateProductInCart();
    });
  });

  test("SAM-24931 @qst @co @epp @safe - Cart page UI", async ({ page }, testInfo) => {
    await test.step("Validate CO EPP cart product, summary and footer", async () => {
      const current = cfg();
      requireProductConfig(current);
      const cart = await addConfiguredEppProduct(page, current, { currencyPattern: /\$\s*[\d.,]+/ });
      await validateEppCartUi(cart,current);
    });
  });

  test("SAM-24942 @qst @co @epp @safe - Step 1: Contact Details Section", async ({ page }, testInfo) => {
    await test.step("Reach CO EPP checkout and validate contact details", async () => {
      const current = cfg();
      requireProductConfig(current);
      const customer = require('../../../../../utils/eppRuntimeData.cjs').getEppContact(current);
      if(!customer)throw Error('EPP_CONTACT_QA_DATA_REQUIRED');
      const cart = await addConfiguredEppProduct(page, current, { currencyPattern: /\$\s*[\d.,]+/ });
      await cart.proceedToAuthenticatedCheckout();
      await validateEppContact(page, current, customer, {purchaseCompany:true});
    });
  });

  test("SAM-24952 @qst @co @epp @safe - Verify Back to Top", async ({ page }, testInfo) => {
    await test.step("Validate Back to Top on the official CO EPP cart", async () => {
      const current = cfg();
      requireProductConfig(current);
      const cart=await addConfiguredEppProduct(page, current, { currencyPattern: /\$\s*[\d.,]+/ });
      try{await validateBackToTop(page);}catch(error){
        if(error.code!=='EPP_TOOLTIP_TRIGGER_NOT_AVAILABLE')throw error;
        await cart.screenshot('co-cart-tooltip-test-data-missing');
        await testInfo.attach('CO tooltip prerequisite',{body:JSON.stringify({market:current.market,environment:current.environment,program:current.program,sku:current.sku,backToTopVisible:true,tooltipTriggerCount:0}),contentType:'application/json'});
        if(current.environment==='S2'&&current.program==='co_epp_agre'){
          testInfo.annotations.push({type:'known-defect',description:'RT-746043: CO_EPP_TOOLTIP_MISSING_RT746043 co_epp_agre; operator confirmed the missing tooltip is the same registered defect.'});
          test.skip(true,'CO_EPP_TOOLTIP_MISSING_RT746043 co_epp_agre: Back to Top is present but tooltip trigger is absent; operator-confirmed RT-746043. Cart screenshot attached.');
        }
        test.skip(true,'MASS_REQUIRED: configured CO EPP cart has Back to Top but no tooltip trigger for the official behind-tooltip scenario; provide an eligible programme SKU/service.');
      }
    });
  });

  test("SAM-24953 @destructive @qst @co @epp @registered - Payment using credit card with reg user", async ({page}, testInfo) => {
    await test.step("Inspect authenticated EPP cart, checkout and payment prerequisites", async () => {
      await runEppPaymentPrerequisiteCase(page,cfg(),{kind:'card'});
    });
  });
});
