import paymentDefect from '../../../../../utils/eppRegisteredPaymentDefect.cjs';
import { test, expect } from "../../../../../utils/eppTestFixtures";
import eppConfigModule from "../../../../../config/markets/epp";
import {runEppPaymentPrerequisiteCase} from '../../../../../flows/eppPaymentPrerequisites';
import { addConfiguredEppProduct, validateEppCheckout, validateEppContact, openEppStore, validateEppCartUi } from "../../../../../flows/eppStorefront";
import { qstEppLoginTest } from '../../../../../flows/smb/qstEppLogin';

const { getEppConfig } = eppConfigModule;
const cfg = () => getEppConfig("CL");

function requireProductConfig(current) {
  if (!current.pdpUrl || !current.sku) throw new Error("CL EPP product fixture unavailable in this run: check the existing ignored runtime-data.json or CL_EPP_QST_PDP_URL/CL_EPP_QST_SKU. No SKIP.");
}

test.describe("CL QST - EPP Official P1", () => {
  test.setTimeout(420000);

  {
    const test = qstEppLoginTest('CL');
    test("SAM-24836 @qst @cl @epp @safe - Epp Login", async ({ runLogin }) => {
      await test.step("Verify authenticated access to the CL EPP homepage", async () => {
        await runLogin();
      });
    });
  }

  test("SAM-24840 @qst @cl @epp @safe - Able to add to Cart from PDP", async ({ page }) => {
    await test.step("Add the configured CL EPP product from PDP", async () => {
      const current = cfg();
      requireProductConfig(current);
      const cart = await addConfiguredEppProduct(page, current, { selectVariant: true, currencyPattern: /\$\s*[\d.,]+/ });
      await cart.validateProductInCart();
    });
  });

  test("SAM-24841 @qst @cl @epp @safe - Cart page UI", async ({ page }) => {
    await test.step("Validate CL EPP cart product, summary and footer", async () => {
      const current = cfg();
      requireProductConfig(current);
      const cart = await addConfiguredEppProduct(page, current, { currencyPattern: /\$\s*[\d.,]+/ });
      await validateEppCartUi(cart,current);
    });
  });

  test("SAM-24851 @qst @cl @epp @safe - Checkout button on cart page", async ({ page }) => {
    await test.step("Validate CL EPP cart checkout navigation", async () => {
      const current = cfg();
      requireProductConfig(current);
      const cart = await addConfiguredEppProduct(page, current, { currencyPattern: /\$\s*[\d.,]+/ });
      await cart.validateCheckoutButton();
      await cart.proceedToAuthenticatedCheckout();
      await validateEppCheckout(page, current);
    });
  });

  test("SAM-24864 @destructive @qst @cl @epp @registered - Payment using credit / Debit card with reg user", async ({page}) => {
    await test.step("Create a new CL EPP card order and validate its public confirmation", async () => {
      await runEppPaymentPrerequisiteCase(page,cfg(),{kind:'card'});
    });
  });

  test("SAM-24865 @destructive @qst @cl @epp - Payment using Direct Bank Transfer", async ({page}) => {
    await test.step("Create a new CL EPP bank order and validate its causal confirmation", async () => {
      const current=cfg();
      const quarantine=await paymentDefect.attachRegisteredPaymentDefect(current,'SAM-24865',test.info());
      if(quarantine)test.skip(true,quarantine);
      await runEppPaymentPrerequisiteCase(page,current,{kind:'transfer'});
    });
  });

  test("SAM-24866 @destructive @qst @cl @epp - Order confirmation screen", async ({page}) => {
    await test.step("Validate this campaign's causal CL EPP order confirmation without another submit", async () => {
      await runEppPaymentPrerequisiteCase(page,cfg(),{kind:'card',confirmationOnly:true});
    });
  });
});
