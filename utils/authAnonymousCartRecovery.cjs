const observations = new WeakMap();

function scope(homeUrl) {
  const home = new URL(homeUrl);
  const market = home.pathname.replace(/^\//, '').replace(/\/$/, '');
  const environment = home.hostname === 'stg2.shop.samsung.com' ? 's2' : home.hostname === 'stg.shop.samsung.com' ? 's1' : null;
  if (home.protocol !== 'https:' || !environment || !['mx','pe','co','cl'].includes(market)) throw Error('Invalid anonymous-cart recovery scope.');
  return { home, market, api: `${environment}-smb-api-cdn.ecom-stg.samsung.com`, prefix: `/tokocommercewebservices/v2/${market}/users/current` };
}

function observeAnonymousCart(page, homeUrl) {
  const target = scope(homeUrl);
  const prior = observations.get(page);
  if (prior) {
    if (prior.home.href !== target.home.href) throw Error('Anonymous-cart observer cannot change market.');
    return;
  }
  const state = { ...target, anonymous: false, cartFailed: false, accessFailed: false, attempted: false, generation: 0 };
  observations.set(page, state);
  page.on('framenavigated', frame => {
    if (frame !== page.mainFrame()) return;
    state.generation++;
    state.anonymous = state.cartFailed = state.accessFailed = false;
  });
  page.on('response', async response => {
    const generation = state.generation;
    try {
      const url = new URL(response.url());
      if (url.hostname !== target.api || response.request().method() !== 'GET') return;
      if (![target.prefix, target.prefix + '/carts/current', target.prefix + '/checkAccess'].includes(url.pathname)) return;
      const body = await response.json();
      if (generation !== state.generation) return;
      if (url.pathname === target.prefix) state.anonymous = response.status() === 200 && body.uid === 'anonymous';
      const servletFailure = response.status() === 400 && body.errors?.some(error => error.type === 'ServletError' && error.message === 'The application has encountered an error');
      if (url.pathname === target.prefix + '/carts/current') state.cartFailed = !!servletFailure;
      if (url.pathname === target.prefix + '/checkAccess') state.accessFailed = !!servletFailure;
    } catch { /* Incomplete evidence never authorizes changing cookies. */ }
  });
}

async function recoverAnonymousCart(page) {
  const state = observations.get(page);
  if (!state || state.attempted || !state.anonymous || !state.cartFailed || !state.accessFailed) return false;
  const current = new URL(page.url());
  if (current.origin !== state.home.origin || current.pathname.replace(/\/$/, '') !== `/${state.market}`) return false;
  const context = page.context();
  if (context.pages().some(candidate => { try { return new URL(candidate.url()).hostname === 'account.samsung.com'; } catch { return false; } })) return false;
  const text = (await page.locator('body').innerText()).replace(/Skip to (?:Header|Main Content|Footer)|Loading\.\.\.|Cargando\.\.\./gi, '').trim();
  if (text) return false;
  const cookies = (await context.cookies()).filter(cookie => cookie.name === `${state.market}-cart` &&
    [state.home.hostname, '.' + state.home.hostname, '.samsung.com'].includes(cookie.domain) && cookie.path === '/');
  if (!cookies.length) return false;
  state.attempted = true;
  // Unlink only the proven inaccessible anonymous cart in this browser. Do not
  // delete a server cart, erase identity/SSO state, or touch another market.
  for (const cookie of cookies) await context.clearCookies({ name: cookie.name, domain: cookie.domain, path: cookie.path });
  return true;
}

module.exports = { observeAnonymousCart, recoverAnonymousCart };
