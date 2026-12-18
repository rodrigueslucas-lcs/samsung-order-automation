const origin = 'https://stg2.shop.samsung.com';
const api = new Set(['https://s2-api-cdn.ecom-stg.samsung.com', 'https://s2-smb-api-cdn.ecom-stg.samsung.com']);

function checkout(url) {
  return url.origin === origin && url.pathname === '/mx/checkout/one' &&
    /^CHECKOUT_STEP_(?:CONTACT_INFO|DELIVERY|PAYMENT)$/.test(url.searchParams.get('step'));
}

function accountResponse(url, user) {
  return api.has(url.origin) && url.pathname === '/tokocommercewebservices/v2/mx/users/current' &&
    typeof user?.uid === 'string' && user.uid.trim() !== '' && !/^anonymous$/i.test(user.uid.trim()) &&
    user.anonymous !== true && user.guest !== true && user.type !== 'guest';
}

module.exports = { origin, checkout, accountResponse };
