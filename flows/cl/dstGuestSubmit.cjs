const detailsPath = /^\/tokocommercewebservices\/v2\/cl\/users\/[^/]+\/carts\/[^/]+\/paymentmodes\/(cl-mercadoCC|cl-UPPMercadoCC)\/details$/;
const upp = 'cl-UPPMercadoCC';
const origin = 'https://s2-smb-api-cdn.ecom-stg.samsung.com';

// CL S2 guest uses the native Mercado card panel. Tie the one permitted POST
// to this cart's latest sandbox quote and a durable hold across executions.
function singleGuestSubmit(hold) {
  let details;
  let submitPath;
  let armed = false;
  let submitted;
  let submittedAt;
  let initial;
  let fraudSent = false;
  let armedQuote;
  let postAttempted = false;
  let reopenedQuote;
  function observe(response) {
    const url = new URL(response.url());
    const mode = detailsPath.exec(url.pathname)?.[1];
    if (url.origin !== origin || !mode || armed) return;
    details = { path: url.pathname, mode, data: response.ok() ? response.json().catch(() => null) : null };
  }
  // UPP uses the submit URL for setup and fraud checks too. Neither envelope
  // may carry a card, token, amount, or any field beyond these four.
  function auxiliary(body, flag, quote) {
    return body?.[flag] === true && Object.keys(body).length === 4 &&
      body.code === upp && body.checksum === quote.checksum &&
      body.merchantReference === quote.merchantReference;
  }
  async function initialize(intercept, body, path) {
    const latest = await verifyQuote().catch(() => null);
    if (!latest || latest !== details || armed || initial || latest.mode !== upp ||
        path !== latest.path.replace(/\/details$/, '/submitOrder') ||
        !auxiliary(body, 'initialSubmit', latest.quote)) return intercept.abort('blockedbyclient');
    initial = latest;
    return intercept.continue();
  }
  function route(intercept) {
    const request = intercept.request();
    if (['GET', 'HEAD', 'OPTIONS'].includes(request.method())) return intercept.fallback();
    postAttempted = true;
    const url = new URL(request.url());
    if (request.method() === 'POST' && url.origin === origin) {
      let body;
      try { body = request.postDataJSON(); } catch { return intercept.abort('blockedbyclient'); }
      if (!armed && !initial && body?.initialSubmit === true && body.code === upp) {
        return initialize(intercept, body, url.pathname);
      }
      if (!armed || url.pathname !== submitPath || !body) return intercept.abort('blockedbyclient');
      if (submitted && initial && !fraudSent && auxiliary(body, 'isFraudSubmit', initial.quote)) {
        fraudSent = true;
        return intercept.continue();
      }
      const valid = armedQuote.mode === upp
        ? body.code === upp && body.paymentModeCode === upp && body.initialSubmit === false &&
          body.submitOrderEnabled === true && body.checksum === armedQuote.quote.checksum &&
          body.merchantReference === initial.quote.merchantReference
        : (!body.paymentModeCode || body.paymentModeCode === 'cl-mercadoCC') &&
          body.submitOrderEnabled !== false && body.initialSubmit !== true;
      if (!submitted && valid && body.isFraudSubmit !== true) {
        submitted = request;
        submittedAt = Date.now();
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
    if (initial && latest.path !== initial.path) throw Error('CL guest cart or payment mode changed.');
    if (reopenedQuote && (latest.path !== reopenedQuote.path || data.checksum !== reopenedQuote.checksum)) {
      throw Error('CL guest checkout changed while reopening UPP.');
    }
    if (latest.mode === upp) {
      if (data.code !== upp || !data.checksum || !data.merchantReference ||
          (initial && initial.quote.checksum !== data.checksum)) throw Error('CL guest UPP quote mismatch.');
      latest.quote = data;
    }
    return latest;
  }
  async function allowPanelReopen() {
    const latest = await verifyQuote();
    if (armed || postAttempted || reopenedQuote || latest !== details || latest.mode !== upp) return false;
    reopenedQuote = { path: latest.path, checksum: latest.quote.checksum };
    return true;
  }
  async function arm() {
    const latest = await verifyQuote();
    if (latest !== details || armed) throw Error('CL guest single submission already armed or stale quote.');
    if (latest.mode === upp && !initial) throw Error('CL guest UPP setup missing.');
    armedQuote = latest;
    submitPath = latest.path.replace(/\/details$/, '/submitOrder');
    hold.begin();
    armed = true;
  }
  function matchesSubmit(response) {
    const url = new URL(response.url());
    return !!submitted && (!initial || response.request() === submitted) && response.request().method() === 'POST' &&
      url.origin === origin && url.pathname === submitPath;
  }
  return { observe, verifyQuote, route, arm, matchesSubmit, allowPanelReopen,
    sent: () => !!submitted, submittedAt: () => submittedAt };
}

module.exports = { singleGuestSubmit };
