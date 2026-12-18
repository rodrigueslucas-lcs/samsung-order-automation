const test = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('@playwright/test');
const { assertScope } = require('../../utils/clDstEppCart.cjs');
const recycle = require('../../flows/cl/recycleFlows.cjs');

const rootUrl = new URL('https://stg2.shop.samsung.com/cl/multistore/alianzas/alianzas/');
const sku = recycle.APPROVED_SKU;
const config = { market: 'CL', environment: 'S2', authSlot: 'primary', program: 'alianzas', sku,
  rootUrl, cartUrl: new URL('cart', rootUrl), pdpUrl: new URL('p/' + sku, rootUrl) };

test('Alianzas Trade-in has a dedicated guard and cannot relax Base Store or mix filter responses', async () => {
  const id = 'SAM-24847';
  const check = cfg => assertScope(cfg, { title: id + ' @dst' }, id, { DST_ENVIRONMENT: 'S2' });
  check(config);
  assert.throws(() => check({ ...config, sku: 'TV', pdpUrl: new URL('p/TV', rootUrl) }), /APPROVED_SKU/);
  assert.throws(() => recycle.assertRecycleScope(config), /APPROVED_S2/);
  const response = {
    url: () => 'https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/alianzas/tradeIn/services/filterDevices?mainProductCode=' + sku + '&provider=PRODUCT-CL&brand',
    request: () => ({ method: () => 'GET' }),
  };
  assert.equal(recycle.filterResponse(response, 'brand'), false);
  assert.equal(recycle.filterResponse(response, 'brand', 'alianzas'), true);
  await assert.rejects(recycle.applyAlianzasTradeIn({ url: () => config.cartUrl.href }, config, { entries: [] }), /CLEAN_CART/);
  await assert.rejects(recycle.applyAlianzasTradeIn({ url: () => rootUrl.href }, config, {}), /SCOPE/);
});

test('Alianzas adds one linked Trade-in, checks persistence twice and leaves the removal control intact', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ serviceWorkers: 'block' });
    const writes = [];
    await page.route('**/*', async route => {
      const request = route.request();
      if (request.url() === config.cartUrl.href) return route.fulfill({ contentType: 'text/html; charset=utf-8', body: wizard });
      const url = new URL(request.url());
      if (url.origin !== 'https://s2-smb-api-cdn.ecom-stg.samsung.com' ||
          !url.pathname.startsWith('/tokocommercewebservices/v2/alianzas/')) return route.abort();
      if (request.method() !== 'GET') writes.push([request.method(), url.pathname.split('/').at(-1)]);
      return route.fulfill({ json: { product: { code: 'T-DEFAULT-TRADEIN' }, result: { code: 'grade' } },
        headers: { 'access-control-allow-origin': '*' } });
    });
    await page.goto(config.cartUrl.href);
    const source = { entryNumber: 1, product: { code: sku }, quantity: 1 };
    const before = { code: 'fixture', entries: [source], totalPrice: { currencyIso: 'CLP', value: 99990 } };
    const service = { serviceType: 'TRADE_IN', serviceProduct: { code: 'T-DEFAULT-TRADEIN' }, quantity: 1 };
    let reads = 0;
    const read = async () => {
      reads++;
      assert.equal(await page.evaluate(() => window.applied), true);
      return { ...before, hasTradeIn: true, entries: [{ ...source, selectedAddedServices: [service] }],
        externalServiceEntries: [{ ...service, provider: 'PRODUCT-CL', orderEntry: source,
          discountAmount: { currencyIso: 'CLP', value: 0 } }] };
    };
    const proof = await recycle.applyAlianzasTradeIn(page, config, before, read);
    assert.equal(reads, 2);
    assert.equal(proof.deleteControlProven, true);
    assert.equal(proof.persisted, true);
    assert.deepEqual(writes, [['POST', 'json'], ['POST', 'services']]);
    assert.equal(await page.evaluate(() => window.deleted), undefined);
  } finally { await browser.close(); }
});

const wizard = `<main><button data-an-la="add service:trade-in" onclick="dialogBox.hidden=false">Recicla y Ahorra</button>
  <div hidden class="service-item__trade-in">Galaxy Book 3 Ultra 16&quot; | Otro GB
    <button onclick="window.deleted=true">Eliminar Recicla y Ahorra</button></div></main>
  <section role="dialog" id="dialogBox" hidden>
    <h1>¿Cómo funciona Recicla y Ahorra?</h1><button onclick="next()">Continuar</button>
  </section>
  <script>
    const api='https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/alianzas/';
    const endpoint=api+'users/current/carts/current/';
    const filter=api+'tradeIn/services/filterDevices?mainProductCode=${sku}&provider=PRODUCT-CL&';
    function next() {
      dialogBox.innerHTML='<h1>Evalúa tu dispositivo</h1><button>SI</button><button onclick="options()">Continuar</button>';
    }
    function options() {
      dialogBox.innerHTML='<mat-radio-button data-an-la="trade-in:select device:NOTEBOOK"><input type="radio" checked></mat-radio-button>'+
        '<button id="brand">Samsung</button><button id="model">Galaxy Book 3 Ultra 16&quot;</button>'+
        '<button>Otro GB</button><button onclick="assess()">Continuar</button>';
      brand.onclick=()=>fetch(filter+'brand');
      model.onclick=()=>fetch(filter+'model');
    }
    async function assess() {
      await fetch(endpoint+'assessment/TRADE_IN/json',{method:'POST'});
      dialogBox.innerHTML='<h1>¡Casi listo! Confirma Recicla y Ahorra</h1><p>Samsung | Galaxy Book 3 Ultra 16&quot; | Otro GB</p>'+
        '<input placeholder="Número de Serie" minlength="8" maxlength="15" required><p>pagarás el precio total de tu nuevo producto</p>'+
        '<input type="checkbox" onchange="add.disabled=!this.checked"><button id="add" disabled>Agregar</button>';
      add.onclick=async()=>{
        await fetch(endpoint+'entries/1/services',{method:'POST'});
        window.applied=true;dialogBox.hidden=true;document.querySelector('main div').hidden=false;
      };
    }
  </script>`;
