const test = require('node:test');
const assert = require('node:assert/strict');
const { restoredEntry } = require('../../utils/mxQstCartIsolation.cjs');
const sku = 'SM-F956BDBMLTM';
const extra = 'SM-F741BAKJLTM';
function sequence() {
  const row = (entryNumber, code) => ({ entryNumber, product: {code}, quantity: 1, giveAway:false, isServiceEntry:false });
  const cart = (kind, code, ...entries) => ({kind, body: { code, user:{uid:'registered'}, entries }});
  return [cart('read','old'), cart('create','fresh',row(0,extra)),
    { kind:'add', body:{ statusCode:'success', quantityAdded:1, entry:row(1,sku) } },
    cart('read','fresh',row(0,extra),row(1,sku))];
}
test('MX S2 accepts only the initially restored Flip6 in the new cart', () => {
  assert.deepEqual(restoredEntry(sequence(),sku), {entryNumber:0,sku:extra});
});
for (const [reason, change] of Object.entries({
  anonymous: e => e.forEach(v => { if (v.body.user) v.body.user.uid = 'anonymous'; }),
  previous: e => e[0].body.entries.push({}),
  user: e => e[1].body.user.uid = 'other',
  cart: e => e[3].body.code = 'other',
  gift: e => e[1].body.entries[0].giveAway = true,
  service: e => e[3].body.entries[0].serviceEntry = true,
  quantity: e => e[3].body.entries[0].quantity = 2,
  unknown: e => e[3].body.entries[0].product.code = 'other',
  extra: e => e[3].body.entries.push({}),
  unsuccessful: e => e[2].body.statusCode = 'failed',
  retry: e => e.splice(2,0,e[2]),
  unavailable: e => delete e[1].body,
  stale: e => e.pop()
})) test('MX refuses ambiguous restoration: '+reason, () => {
  const events = sequence();
  change(events);
  assert.equal(restoredEntry(events,sku),null);
});
