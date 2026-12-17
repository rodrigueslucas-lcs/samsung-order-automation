const detailsPath = /^\/tokocommercewebservices\/v2\/cl\/users\/[^/]+\/carts\/[^/]+\/paymentmodes\/cl-mercadoCC\/details$/;
const origin = 'https://s2-smb-api-cdn.ecom-stg.samsung.com';

// CL S2 guest uses the native Mercado card panel. Tie the one permitted POST
// to this cart's latest sandbox quote and a durable hold across executions.
function singleGuestSubmit(hold) {
  let details;
  let submitPath;
  let armed = false;
  let sent = false;
  function observe(response) {
    const url = new URL(response.url());
    if (url.origin !== origin || !detailsPath.test(url.pathname) || armed) return;
    details = { path: url.pathname, data: response.ok() ? response.json().catch(() => null) : null };
  }
  function route(intercept) {
    const request = intercept.request();
    if (['GET', 'HEAD', 'OPTIONS'].includes(request.method())) return intercept.fallback();
    const url = new URL(request.url());
    if (request.method() === 'POST' && armed && !sent && url.origin === origin && url.pathname === submitPath) {
      let body;
      try { body = request.postDataJSON(); } catch { return intercept.abort('blockedbyclient'); }
      if (body && (!body.paymentModeCode || body.paymentModeCode === 'cl-mercadoCC') &&
          body.submitOrderEnabled !== false && body.initialSubmit !== true) {
        sent = true;
        return intercept.continue();
      }
    }
    return intercept.abort('blockedbyclient');
  }
  async function verifyQuote() {
    const latest = details;
    const data = await latest?.data;
    const sandbox = data?.params?.some(p => p.key === 'testUserEmailId' &&
      /^[^@\s]+@testuser\.com$/i.test(p.value?.value ?? p.value));
    if (latest !== details || !sandbox || data.submitOrderEnabled !== true || data.totalChanged !== false) {
      throw Error('CL guest requires a verified sandbox buyer and stable quote.');
    }
    return latest;
  }
  async function arm() {
    const latest = await verifyQuote();
    if (latest !== details || armed) throw Error('CL guest single submission already armed or stale quote.');
    submitPath = latest.path.replace(/\/details$/, '/submitOrder');
    hold.begin();
    armed = true;
  }
  function matchesSubmit(response) {
    const url = new URL(response.url());
    return sent && response.request().method() === 'POST' &&
      url.origin === origin && url.pathname === submitPath;
  }
  return { observe, verifyQuote, route, arm, matchesSubmit, sent: () => sent };
}

module.exports = { singleGuestSubmit };
