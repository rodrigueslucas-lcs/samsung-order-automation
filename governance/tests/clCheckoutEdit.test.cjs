const test = require('node:test');
const assert = require('node:assert/strict');
const { matchesRole, verifyPair } = require('../../flows/cl/clCheckoutEdit.cjs');
const { ownedAddressSession } = require('../../utils/dstOwnedAddressWrites.cjs');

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
  const api = 'https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/cl/users/current/';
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
