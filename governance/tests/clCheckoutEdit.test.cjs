const test = require('node:test');
const assert = require('node:assert/strict');
const { matchesRole, verifyPair, checkoutOwnership, editedPairPersisted, saveCheckoutPair } = require('../../flows/cl/clCheckoutEdit.cjs');
const { ownedAddressSession } = require('../../utils/dstOwnedAddressWrites.cjs');
const api = 'https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/cl/users/current/';

const fixtures = [true,false].map(shipping => ({
  shipping, street:'QA AUTOMATION ABCDEFGH', number:'123', commune:'Alhué',
}));
const rows = fixtures.map(f => ({
  id:f.shipping ? 'S' : 'B', line2:f.street, line1:f.number, town:f.commune,
  region:{name:'Metropolitana de Santiago'}, defaultAddress:false, visibleInAddressBook:true,
  isUserWantTaxInvoice:false, shippingAddress:f.shipping, billingAddress:!f.shipping,
}));
const cart = {
  deliveryAddress:rows[0], billingAddress:rows[1], pickupItemsQuantity:0,
  deliveryOrderGroups:[{deliveryMode:{code:'home'}}],
};

test('CL Boleta requires distinct saved shipping and billing rows linked by both cart IDs', () => {
  verifyPair(cart, rows, fixtures);
  for (const saved of [[rows[0]], rows.slice().reverse(), [rows[0], rows[0]],
    [rows[0], {...rows[1], id:'other'}]]) {
    assert.throws(() => verifyPair(cart, saved, fixtures), /PAIR_NOT_PROVEN/);
  }
  for (const change of [{id:'other'}, {line2:'other'}, {line1:'124'}, {town:'other'},
    {billingAddress:false}, {shippingAddress:true}, {isUserWantTaxInvoice:true},
    {defaultAddress:true}, {visibleInAddressBook:false}, {region:null}]) {
    assert.throws(() => verifyPair({...cart, billingAddress:{...rows[1],...change}}, rows, fixtures), /PAIR_NOT_PROVEN/);
  }
  assert.throws(() => verifyPair({...cart, pickupItemsQuantity:1}, rows, fixtures), /HOME_DELIVERY/);
});

test('same-street cleanup retains pre-existing and unrelated IDs, even after partial persistence', async () => {
  const baseline = [{...rows[1], id:'old'}];
  const unrelated = {...rows[0], id:'another', line2:'another street'};
  for (const added of [rows, [rows[0]], [rows[1]]]) {
    let current = [...baseline, unrelated, ...added];
    const removed = [];
    const reads = {scope:{api}, read:async()=>current,
      addressRequest:()=>({method:()=>'GET',url:()=>api+'addresses',allHeaders:async()=>({})})};
    const page = {context:()=>({request:{delete:async url=>{
      const id = url.split('/').at(-1);
      removed.push(id);
      current = current.filter(row => row.id !== id);
      return {ok:()=>true};
    }}})};
    const session = ownedAddressSession(page, reads, baseline, fixtures, matchesRole,
      {ALLOW_PROFILE_WRITE:'1'}, {timeoutMs:200});
    if (added.length === 2) verifyPair(cart, await session.proveSaved(), fixtures);
    else await assert.rejects(session.proveSaved(), /independently saved/);
    await session.cleanup();
    assert.deepEqual(removed, added.map(row => row.id));
    assert.deepEqual(current, [...baseline, unrelated]);
  }
});

test('CL Edit pins both IDs and refuses replacement, partial edits and drift of either role', () => {
  const original = { ...fixtures[0], apartment:'101' };
  const changed = { ...original, street:original.street + ' B', number:'124' };
  const edited = { ...rows[0], line2:changed.street, line1:changed.number, apartment:changed.apartment };
  const proof = payload => editedPairPersisted(payload, rows, changed, fixtures[1]);
  assert.equal(proof([rows[1], edited]), true);
  assert.equal(proof(rows), false);
  assert.equal(proof([edited, rows[1], {...edited,id:'duplicate'}]), false);
  const ownership = checkoutOwnership();
  assert.throws(() => ownership.allowChange(changed), /SCOPE/);
  ownership.pin(rows);
  assert.equal(ownership.matches(edited, original), false);
  ownership.allowChange(changed);
  assert.equal(ownership.matches(edited, original), true);
  assert.equal(ownership.matches({...rows[0], apartment:'101'}, original), true);
  for (const change of [{id:'old'}, {id:'B'}, {line1:'123'}, {line2:original.street},
    {town:'other'}, {apartment:'other'}, {defaultAddress:true}, {billingAddress:true}]) {
    const row = { ...edited, ...change };
    assert.equal(ownership.matches(row, original), false);
    if (row.id !== 'B') assert.equal(proof([row, rows[1]]), false);
  }
  for (const change of [{id:'other'}, {line2:changed.street}, {line1:'124'}, {apartment:'other'}]) {
    assert.equal(proof([edited, {...rows[1],...change}]), false);
  }
});

for (const epp of [false, true]) test('CL ' + (epp ? 'Alianzas' : 'Base Store') +
  ' edits the saved shipping row only, verifies the new fields and cleans both owned IDs', async () => {
  const programme = require('../../utils/clDstEppCheckoutEdit.cjs');
  const root = epp ? programme.root : 'https://stg2.shop.samsung.com/cl/';
  const endpoint = epp ? programme.api : api;
  const browser = await require('@playwright/test').chromium.launch({headless:true});
  const previous = process.env;
  try {
    process.env = { ...previous, ALLOW_PROFILE_WRITE:'1', TEST_MARKET:'CL', TEST_SUITE:'DST',
      TEST_STORE:epp ? 'EPP' : 'BASE_STORE', DST_PRIORITY:'P2', DST_ENVIRONMENT:'S2', ENVIRONMENT:'S2',
      DST_DIRECT_ORDER_ID:'', ALLOW_PAYMENT_SUBMIT:'0', ALLOW_ORDER_SUBMIT:'0',
      ALLOW_REWARDS_REDEEM:'0', ALLOW_CRONJOB_RUN:'0' };
    const page = await browser.newPage();
    const old = { ...rows[0], id:'old', line2:'Other' };
    let current = [old];
    const removed = [];
    const reads = {
      scope:{api:endpoint},
      addressRequest:()=>({method:()=>'GET',url:()=>endpoint+'addresses',allHeaders:async()=>({})}),
      read:async key => key === 'addresses' ? current : { ...cart, deliveryAddress:current[1], billingAddress:current[2] },
    };
    page.context().request.delete = async url => {
      const id = url.split('/').at(-1);
      removed.push(id);
      current = current.filter(row => row.id !== id);
      return {ok:()=>true};
    };
    const body = `
      <section data-activestepname="CHECKOUT_STEP_DELIVERY">
        <div class="address-details"><div class="delivery-item-actions">
          <a class="actions__edit" href="#" onclick="event.preventDefault();history.pushState({},'', '?step=CHECKOUT_STEP_DELIVERY');fetch('${endpoint}carts/current/deliverymodes/options')">Editar</a>
        </div></div>
        <app-customer-address-v2>
          <input type="checkbox" name="saveInAddressBook" checked>
          <input type="radio" name="addressOptionShipping" value="SAVED_ADDRESS" checked>
          <app-address-list-v2>
            <div class="address-box"><input type="radio" value="old"><span class="saved-address__actions">
              <a class="actions__edit" onclick="window.unrelated=true">Editar</a></span></div>
            <div class="address-box"><input type="radio" value="S" checked><span id="destination"></span>
              <span class="saved-address__actions"><a class="actions__edit" onclick="editor.hidden=false">Editar</a></span></div>
          </app-address-list-v2>
          <input name="apartment">
          <div hidden id="editor">
            <input name="line1" value="123" id="num"><input name="line2" id="street">
            <mat-select name="regionIso">Metropolitana</mat-select><mat-select name="town">Alhué</mat-select>
            <button onclick="persist(street.value,num.value).then(() => destination.textContent=street.value+' '+num.value)">Guardar dirección</button>
          </div>
        </app-customer-address-v2>
        <input type="checkbox" checked name="termsAndCondition">
        <app-billing-address-v2><input type="checkbox" name="companyDetails"><input type="checkbox" checked name="sameAsShipping"></app-billing-address-v2>
        <button onclick="history.pushState({},'', '?step=CHECKOUT_STEP_PAYMENT')">Continuar al pago</button>
      </section>`;
    await page.route('**/*', route => route.fulfill(route.request().url().startsWith(endpoint)
      ? {body:'{}',headers:{'Access-Control-Allow-Origin':'*'}} : {body,contentType:'text/html; charset=utf-8'}));
    await page.exposeFunction('persist', (line2, line1) => {
      current = [old, { ...current[1], line2, line1 }, current[2]];
    });
    await page.goto(root + 'checkout/one?step=CHECKOUT_STEP_DELIVERY');
    const enter = async (page, step, address) => {
      current = [old, ...rows.map(row => ({...row, line2:address.street, apartment:'101'}))];
      await page.evaluate(value => { street.value = destination.textContent = value; }, address.street);
    };
    let verified = false, ownerChecks = 0;
    const proof = await saveCheckoutPair(page, reads, {...fixtures[0], region:'Metropolitana'}, enter, {
      alianzas: epp ? {
        config:{ market:'CL', program:'alianzas', environment:'S2', authSlot:'primary', sku:'TEST',
          rootUrl:new URL(root), cartUrl:new URL(root+'cart'), pdpUrl:new URL(root+'p/TEST') },
        info:{ title:'SAM-24854 @dst' },
        async verifyOwner() { ownerChecks++; },
        async continueToPayment(step, save) {
          assert.equal(await save.isChecked(), true);
          await step.getByRole('button',{name:/Continuar al pago/i}).click();
        },
      } : undefined,
      edit:true, afterSave:async marker => {
        assert.equal(marker, current[1].line2);
        assert.notEqual(marker, current[2].line2);
        assert.equal(current[1].line1, '124');
        verified = true;
      },
    });
    assert.equal(verified, true);
    assert.equal(ownerChecks, epp ? 4 : 0);
    assert.equal(proof.shippingEditPersistedOnSameId, true);
    assert.equal(await page.evaluate(() => window.unrelated), undefined);
    assert.deepEqual(removed, ['S','B']);
    assert.deepEqual(current, [old]);
  } finally {
    process.env = previous;
    await browser.close();
  }
});
