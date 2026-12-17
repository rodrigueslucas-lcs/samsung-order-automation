const { randomBytes } = require('node:crypto');

function newInbox() {
  // Checkout contact accepts up to 40 characters including the domain.
  return 'pe-' + randomBytes(10).toString('hex');
}

function checkInbox(expected, current, origin) {
  if (!/^pe-[a-f0-9]{20}$/.test(expected) || current !== expected || origin !== 'https://www.mailinator.com') {
    throw Error('PE tracking inbox identity changed.');
  }
}

// POST is released only after the caller has written the cross-run hold
// and card journal. A rejected or ambiguous response never permits replay.
function singleSubmit() {
  let state = 'initial';
  function arm() {
    if (state !== 'initial') throw Error('PE tracking checkout cannot be armed twice.');
    state = 'ready';
  }
  function route(intercept) {
    const request = intercept.request();
    if (['GET', 'HEAD', 'OPTIONS'].includes(request.method())) return intercept.fallback();
    const url = new URL(request.url());
    if (state !== 'ready' || request.method() !== 'POST' ||
        url.origin !== 'https://s2-smb-api-cdn.ecom-stg.samsung.com' ||
        !/^\/tokocommercewebservices\/v2\/pe\/users\/[^/]+\/carts\/[^/]+\/paymentmodes\/pe-mercadoCC\/submitOrder$/.test(url.pathname)) {
      return intercept.abort('blockedbyclient');
    }
    state = 'locked';
    let body;
    try { body = request.postDataJSON(); } catch { return intercept.abort('blockedbyclient'); }
    if (body?.paymentModeCode !== 'pe-mercadoCC' || body.submitOrderEnabled !== true ||
        !/^[^@\s]+@testuser\.com$/i.test(body.testUserEmailId)) return intercept.abort('blockedbyclient');
    state = 'sent';
    return intercept.continue();
  }
  function assertSent() {
    if (state !== 'sent') throw Error('PE tracking sandbox submission not proven. Do not repeat.');
  }
  return { arm, route, assertSent };
}

module.exports = { newInbox, checkInbox, singleSubmit };
