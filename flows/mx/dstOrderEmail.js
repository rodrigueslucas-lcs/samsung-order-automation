import { expect } from '@playwright/test';
import ProductPage from '../../pages/ProductPage';
import CartPage from '../../pages/CartPage';
import MxCheckoutPage from '../../pages/MxCheckoutPage';
import cartReadback from '../../utils/mxCartReadback.cjs';
import { selectMxStandardDeliveryAndContinue } from './guestStandardPayment';

// This receipt goes to a public QA mailbox. Never use the ordinary customer
// fixture or unmasked BasePage captures for this checkout.
export async function reachMxEmailPayment(page, config, email) {
  if (!/^mx-[a-f0-9]{20}@mailinator\.com$/.test(email)) throw Error('MX QA recipient required');
  const product = new ProductPage(page, {
    cartReadback: cartReadback.readMxCartSku, reuseLoadedPdp: true,
    setupUrl: config.bootstrapUrl.href, sku: config.sku, pdpUrl: config.pdpUrl.href, cartUrl: config.cartUrl.href,
  });
  const cart = new CartPage(page, {
    cartUrl: config.cartUrl.href, sku: config.sku, productNamePattern: null,
    checkoutButtonPattern: /Finalizar Compra/i,
  });
  const checkout = new MxCheckoutPage(page);
  for (const po of [product, cart, checkout]) po.screenshot = async () => {};
  await product.addConfiguredPdpToCart({ waitForCartMutation: true });
  await cart.proceedToCheckout();
  const field = page.getByRole('textbox', { name: 'email', exact: true }).filter({visible:true});
  if (/CHECKOUT_STEP_CONTACT_INFO/.test(page.url())) await field.fill(email);
  else await checkout.startGuest(email);
  if (await field.inputValue() !== email) throw Error('MX QA contact identity not retained');
  await checkout.fillContact({firstName:'Cliente', lastName:'Prueba', phone:'5500000000'});
  await checkout.validateCheckoutSummary(config.sku);
  await checkout.fillDelivery({postalCode:'01000', street:'Calle Ficticia de Prueba', exteriorNumber:'999'});
  await selectMxStandardDeliveryAndContinue(page, checkout, {
    delivery:'STANDARD_OR_NEXT_DAY', acceptProductConditions:true,
    waitForGroupDefaults:config.sku === 'SM-S936BDBMLTM',
  });
  await expect(page).toHaveURL(config.baseUrl.href + 'checkout/one?step=CHECKOUT_STEP_PAYMENT');
}
