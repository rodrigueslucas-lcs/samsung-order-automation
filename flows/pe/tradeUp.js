import {expect, test} from '@playwright/test';
import peConfig from '../../config/markets/pe';
import {withPeTradeCart} from './tradeCart';
import evidence from './tradeUpEvidence.cjs';
import desktopViewport from '../../utils/desktopViewport.cjs';
import vip from '../../utils/peDstEppCart.cjs';

export function peTradeUpConfig(env = process.env) {
  // The normal Flip6 fixture offers trade-in only. PE Trade-up is Ecocanje.
  if (env.PE_QST_SKU || env.PE_QST_PDP_URL || peConfig.targetEnvironment(env) !== 'S2') {
    return peConfig.getPeQstConfig(env);
  }
  return peConfig.getPeQstConfig({...env, PE_QST_SKU:'UN65DU8200GXPE'});
}

async function openEcocanje(page, cfg, cart) {
  evidence.sourceEntry(cart,cfg.sku);
  const main = page.getByRole('main');
  const add = main.locator('button[data-an-la="add service:trade-up"]');
  await expect(add).toBeEnabled({timeout:30000});
  await add.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', {name:'Recicla tu equipo con Ecocanje'})).toBeVisible({timeout:30000});
  // S2 loads the instructions separately. That render resets the brand
  // accordion if a product was selected while the CMS request was pending.
  await expect(dialog.locator('.modal__section-title').filter({hasText:/tres simples pasos/i}))
    .toBeVisible({timeout:30000});
  for (const [name, value] of [['Selecciona el producto','OLED TVs'],['Selecciona la marca','Samsung']]) {
    const header = dialog.getByRole('button', {name, exact:true});
    await expect(header).toBeEnabled({timeout:30000});
    await expect(header).toHaveAttribute('aria-expanded','false');
    // In S2 Enter can open the panel while the brand accordion is still
    // pointer-disabled. The list then remains visible but cannot be selected.
    if (name === 'Selecciona la marca' && cfg.environment === 'S2') {
      await expect(dialog.getByRole('progressbar')).toHaveCount(0, {timeout:30000});
      await expect(header).not.toHaveCSS('pointer-events', 'none', {timeout:30000});
      await header.click({timeout:30000});
    } else if (name === 'Selecciona la marca') {
      await expect(dialog.getByRole('progressbar')).toHaveCount(0, {timeout:30000});
      await header.focus();
      await expect(header).toBeFocused();
      await header.press('Enter');
    } else {
      await header.click({timeout:45000});
    }
    await expect(header).toHaveAttribute('aria-expanded','true');
    const region = dialog.getByRole('region',{name,exact:true});
    const option = region.getByRole('listitem').filter({hasText:new RegExp('^'+value+'$')});
    await expect(option).toBeVisible({timeout:30000});
    await option.scrollIntoViewIfNeeded();
    await option.click({timeout:45000});
    await expect(region).toBeHidden({timeout:15000});
  }
  await dialog.getByRole('button', {name:'Continuar', exact:true}).click();
  await expect(dialog.getByRole('heading', {name:'Ingrese el número de serie'})).toBeVisible({timeout:30000});
  return dialog;
}

async function ecocanjeQuote(dialog) {
  const serial = dialog.getByRole('textbox',{name:/Digite su número de serie/i});
  await expect(serial).toBeVisible();
  await serial.fill('QATESTPE0001');
  const next = dialog.getByRole('button',{name:'Continuar',exact:true});
  await next.click();
  await expect(dialog.getByRole('heading',{name:'Agregar el descuento por Ecocanje'})).toBeVisible({timeout:30000});
  await expect(dialog.getByRole('heading',{name:'Samsung OLED TVs'})).toBeVisible();
  const discount = evidence.quotedDiscount(await dialog.innerText());
  const terms = dialog.getByRole('checkbox',{name:/programa Ecocanje/});
  await expect(terms).not.toBeChecked();
  await expect(next).toBeDisabled();
  await terms.locator('xpath=ancestor::mat-checkbox[1]').locator('.mdc-checkbox').click();
  await expect(terms).toBeChecked();
  await expect(next).toBeEnabled();
  return {next, discount};
}

async function confirmEcocanje(dialog, next, readCart, vipSource) {
  const page = dialog.page();
  const servicePosts = [];
  function observe(response) {
    const url = new URL(response.url());
    if (response.request().method() === 'POST' &&
        (vipSource ? vip.matchesCartAction(url.origin + url.pathname, vipSource, 'service') :
          url.origin === 'https://s2-smb-api-cdn.ecom-stg.samsung.com' &&
          /^\/tokocommercewebservices\/v2\/pe\/users\/current\/carts\/[^/]+\/entries\/\d+\/services$/.test(url.pathname))) {
      servicePosts.push(response.status());
    }
  }
  page.on('response',observe);
  try {
    await assessEcocanje(page,dialog,next,vipSource);
    // The assessment can dismiss the dialog before the service POST ends.
    // Keep the page alive until the cart renders the applied value.
    const main = page.getByRole('main');
    await expect(main.getByText(/Descuento Ecocanje aplicado/i).first()).toBeVisible({timeout:45000});
    await expect.poll(async () => {
      const cart = await readCart();
      const linked = cart.entries?.[0]?.selectedAddedServices || [];
      return linked.some(s => s.serviceType === 'TRADE_UP');
    }, {timeout:30000, message:'The cart must link the applied Trade-up before reload'}).toBe(true);
    await test.info().attach('PE Ecocanje service responses', {
      body:JSON.stringify({servicePosts}),contentType:'application/json'
    });
    if (servicePosts.length && (servicePosts.length !== 1 || ![200,201,204].includes(servicePosts[0]))) {
      throw Error('PE_ECOCANJE_UNEXPECTED_SERVICE_WRITE');
    }
  } catch (error) {
    if (await dialog.isVisible()) {
      await test.info().attach('PE Ecocanje after assessment',{
        body:await dialog.screenshot({animations:'disabled',mask:[dialog.getByRole('textbox')]}),contentType:'image/png'
      });
      const cart = await readCart();
      await test.info().attach('PE Ecocanje application status',{
        body:JSON.stringify({servicePosts,progress:await dialog.getByRole('progressbar').isVisible(),
          applied:cart.hasTradeUp===true, linkedCount:cart.entries?.[0]?.selectedAddedServices?.length}),
        contentType:'application/json'
      });
    }
    throw error;
  } finally {
    page.off('response',observe);
  }
}

async function assessEcocanje(page,dialog,next,vipSource) {
  const assessment = page.waitForResponse(response => {
    const url = new URL(response.url());
    return response.request().method() === 'POST' &&
      (vipSource ? vip.matchesCartAction(url.origin + url.pathname, vipSource, 'assessment') :
        url.origin === 'https://s2-smb-api-cdn.ecom-stg.samsung.com' &&
        /^\/tokocommercewebservices\/v2\/pe\/users\/current\/carts\/[^/]+\/assessment\/TRADE_UP\/json$/.test(url.pathname));
  }, {timeout:60000});
  const [response] = await Promise.all([assessment, next.click()]);
  expect(response.status()).toBe(200);
  const result = await response.json();
  const diagnostics = {
    status:response.status(), category:'TRADE_UP',
    resultType:typeof result.result,
    errorCount:result.result?.errorMessages?.length,
    allowZeroValue:result.result?.allowZeroValue
  };
  await test.info().attach('PE Ecocanje assessment',{body:JSON.stringify(diagnostics),contentType:'application/json'});
  await expect(dialog).toBeHidden({timeout:60000});
}

export async function verifyPeTradeUp(page, cfg) {
  if (cfg.environment !== 'S2' || cfg.cartUrl.href !== 'https://stg2.shop.samsung.com/pe/cart') {
    throw Error('BLOCKED: PE_TRADE_UP_S2_SIMULATOR_REQUIRED');
  }
  // On short desktops the nested selector scrolls behind the dialog wrapper.
  await desktopViewport.setDesktopViewport(page, {width:1440,height:1000});
  return withPeTradeCart(page,cfg,async ({readCart}) => {
    const before = await readCart();
    return applyEcocanje(page, cfg, before, readCart, false);
  });
}

export async function verifyPeEppTradeUp(page, cfg, info, before, readCart) {
  vip.assertScope(cfg, info, 'SAM-25121');
  await expect(page).toHaveURL(cfg.cartUrl.href);
  vip.checkSource(before, cfg.sku, before.code);
  return applyEcocanje(page, cfg, before, readCart, true);
}

async function applyEcocanje(page, cfg, before, readCart, epp) {
    const dialog = await test.step('Identify Trade-up and select Samsung OLED TVs in Ecocanje', async () => {
      try { return await openEcocanje(page, cfg, before); }
      catch (error) {
        const state = await page.getByRole('dialog').evaluateAll(dialogs => dialogs.map(dialog =>
          [...dialog.querySelectorAll('.trade-up__wrapper, .trade-up__dropdown-option')].map(el => {
            const {left,top,width,height} = el.getBoundingClientRect();
            const styles=getComputedStyle(el);
            const target=document.elementFromPoint(left+width/2,top+height/2);
            return {kind:el.classList[0],width,height,pointer:styles.pointerEvents,
              overflow:styles.overflow,active:el.contains(target),hit:target?.classList?.[0]};
          })));
        await test.info().attach('PE Ecocanje selection state', {
          body:JSON.stringify(state),contentType:'application/json'
        });
        await test.info().attach('PE Ecocanje selection before cart cleanup', {
          body:await page.screenshot({animations:'disabled'}),contentType:'image/png'
        });
        throw error;
      }
    });
    const {next,discount} = await test.step('Validate the synthetic QA serial, quote and terms gate', () =>
      ecocanjeQuote(dialog));
    await test.step('Apply Ecocanje to the cart once', () => confirmEcocanje(dialog,next,readCart,epp ? before : null));
    return test.step('Prove the linked Trade-up and quoted PEN discount after reload',async () => {
      const main = page.getByRole('main');
      // Capture the native applied state before the reload can clear it.
      const serviceAdded = await readCart();
      const persisted = serviceAdded.entries?.[0]?.selectedAddedServices || [];
      await test.info().attach('PE Ecocanje immediate state',{body:JSON.stringify({
        total:serviceAdded.totalPrice?.value,discount,
        services:persisted.map(s=>({type:s.serviceType,sku:s.serviceProduct?.code,discount:s.discountAmount?.value})),
        offersAdd:await main.locator('[data-an-la="add service:trade-up"]').isVisible(),
      }),contentType:'application/json'});
      await test.info().attach('PE Ecocanje before reload',{body:await main.screenshot({animations:'disabled'}),contentType:'image/png'});
      await page.reload({waitUntil:'domcontentloaded'});
      await expect(main.getByText(cfg.sku,{exact:true})).toBeVisible({timeout:30000});
      const after = await readCart();
      const [row] = after.entries;
      const services = row.selectedAddedServices || [];
      const serviceInfo = s => ({type:s.serviceType, sku:s.serviceProduct?.code, quantity:s.quantity,
        source:s.orderEntry?.product?.code, entry:s.orderEntry?.entryNumber, discount:s.discountAmount?.value,
        currency:s.discountAmount?.currencyIso});
      await test.info().attach('PE Ecocanje cart proof',{body:JSON.stringify({
        before:before.totalPrice?.value,after:after.totalPrice?.value,discount,
        line:row.totalPrice?.value,entry:row.entryNumber,sku:row.product?.code,quantity:row.quantity,
        selected:services.map(serviceInfo),external:after.externalServiceEntries?.map(serviceInfo),
        controls:await main.locator('button[aria-label]').evaluateAll(buttons=>buttons.map(b=>b.getAttribute('aria-label')).filter(text=>/remove|canje|trade|eliminar/i.test(text))),
        visibleLabels:(await main.innerText()).split('\n').filter(line=>/canje|OLED TVs|^[- ]*S\//i.test(line)).slice(0,18)
      }),contentType:'application/json'});
      await test.info().attach('PE Ecocanje cart after reload',{body:await main.screenshot({animations:'disabled'}),contentType:'image/png'});
      evidence.verifyLinkedDiscount(before, after, cfg.sku, discount);
      await expect(main.getByText(/Samsung OLED TVs/i).first()).toBeVisible();
      const remove = main.getByRole('button',{name:/(Remove|Eliminar).*(Ecocanje|Trade[- ]?Up)/i});
      await expect(remove).toBeEnabled();
      if (epp) {
        await expect(remove).toBeVisible();
        await expect(remove.locator('mat-icon svg:visible')).toHaveCount(1);
      }
      return {sku:cfg.sku,service:'TRADE_UP',discount,currency:'PEN',persisted:true,serialStrategy:'SYNTHETIC_QA_FORMAT'};
    });
}
