const carts = 'https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/pe/users/current/carts';
const current = carts + '/current';
const entries = current + '/entries';
const failure = () => new Error('PE Add response unproven or interrupted; Add will not be repeated.');

async function bounded(read, timeout) {
  let timer;
  try {
    return await Promise.race([
      read(),
      new Promise((_, reject) => { timer = setTimeout(() => reject(failure()), timeout); }),
    ]);
  } finally { clearTimeout(timer); }
}

// Chromium can deliver 200 headers and then net::ERR_ABORTED without ever
// resolving response.finished(). Retain the native pre-click cart for this
// one recovery path. A rendered SKU by itself might predate the click.
function watchPeAdd(page, sku, timeout = 8000) {
  let before, clicked = false;
  const capture = response => {
    const path = response.url().split('?')[0];
    if ((path === current && response.request().method() === 'GET' && response.status() === 200) ||
        (path === carts && response.request().method() === 'POST' && response.status() === 201)) {
      before = bounded(() => response.json(), timeout).catch(() => null);
    }
  };
  const dispose = () => page.off('response', capture);
  page.on('response', capture);
  return {
    dispose,
    beforeClick() {
      dispose();
      if (clicked) throw failure();
      clicked = true;
    },
    async confirm(response) {
      if (!clicked || !response?.ok()) throw failure();
      const request = response.request();
      if (request.method() !== 'POST' || request.url().split('?')[0] !== entries) throw failure();
      let body;
      try {
        body = await bounded(async () => {
          if (await response.finished()) throw failure();
          return response.json();
        }, timeout);
      } catch (error) {
        if (error instanceof SyntaxError || response.status() !== 200 ||
            request.failure()?.errorText !== 'net::ERR_ABORTED') throw failure();
        const posted = request.postDataJSON();
        const prior = await before;
        if (posted?.product?.code !== sku || posted.quantity !== 1 ||
            prior?.type !== 'cartWsDTO' || !prior.code || !prior.guid ||
            prior.totalItems !== 0 || !Array.isArray(prior.entries) || prior.entries.length) throw failure();
        const result = await page.context().request.get(current + '?fields=FULL&lang=es_PE&curr=PEN', {
          maxRedirects: 0, timeout: 20000, headers: { 'Cache-Control': 'no-cache' },
        });
        try {
          if (result.status() !== 200) throw failure();
          const after = await bounded(() => result.json(), timeout);
          const row = after?.entries?.[0];
          if (after?.type !== 'cartWsDTO' || after.code !== prior.code || after.guid !== prior.guid ||
              after.totalItems !== 1 || !Array.isArray(after.entries) || after.entries.length !== 1 ||
              row?.product?.code !== sku || row.quantity !== 1 || row.giveAway !== false ||
              row.isServiceEntry !== false) throw failure();
        } finally { await result.dispose(); }
        console.log('PE Add interrupted after HTTP 200. Same cart confirmed empty to one configured unit. Checking rendered cart.');
        return;
      }
      if (body?.statusCode !== 'success' || body.entry?.product?.code !== sku) {
        throw new Error('PE Add response did not confirm the configured product; Add will not be repeated.');
      }
    },
  };
}

module.exports = { watchPeAdd };
