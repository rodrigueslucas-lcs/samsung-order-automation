const origin = 'https://stg2.shop.samsung.com';
const api = new Set(['https://s2-api-cdn.ecom-stg.samsung.com', 'https://s2-smb-api-cdn.ecom-stg.samsung.com']);

function checkout(url) {
  return url.origin === origin && url.pathname === '/mx/checkout/one' &&
    url.searchParams.getAll('step').length === 1 && /^CHECKOUT_STEP_(?:CONTACT_INFO|DELIVERY|PAYMENT)$/.test(url.searchParams.get('step'));
}

function accountResponse(url, user) {
  return api.has(url.origin) && url.pathname === '/tokocommercewebservices/v2/mx/users/current' &&
    typeof user?.uid === 'string' && user.uid.trim() !== '' && !/^(?:anonymous|guest)$/i.test(user.uid.trim()) &&
    user.anonymous !== true && user.guest !== true && !/^guest$/i.test(user.type);
}

const { signInAtCheckout: signIn } = require('./dstCheckoutSignIn.cjs');
const signInAtCheckout = (page, options) => signIn('mx', page, options);

module.exports = { origin, checkout, accountResponse, signInAtCheckout };
