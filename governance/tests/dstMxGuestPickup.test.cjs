const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

test('MX pickup rejects mismatched scopes, repeats and missing permissions before configuration', async () => {
  const source = fs.readFileSync('flows/mx/dstReviewOrder.js', 'utf8')
    .replace(/^import .+;\r?\n/gm, '').replace(/^export /gm, '');
  const env = { DST_DIRECT_ORDER_ID:'SAM-24998', DST_ENVIRONMENT:'S2', TEST_MARKET:'MX',
    TEST_STORE:'BASE_STORE', TEST_SUITE:'DST', DST_PRIORITY:'P2', ALLOW_ORDER_SUBMIT:'1', ALLOW_PAYMENT_SUBMIT:'1' };
  const run = (overrides, metadata = {}) => vm.runInNewContext(source + '\nplaceMxPickupOrder;', {
    process:{ env:{ ...env, ...overrides } },
    mx:{ getMxConfig: () => assert.fail('invalid scope reached configuration') },
  })(null, { title:'SAM-24998 @dst', retry:0, repeatEachIndex:0, ...metadata });
  for (const key of Object.keys(env)) {
    await assert.rejects(run({ [key]:undefined }), /MX_PICKUP_DIRECT_S2_REQUIRED/);
  }
  for (const metadata of [{ retry:1 }, { repeatEachIndex:1 }, { title:'SAM-24997 @dst' }]) {
    await assert.rejects(run({}, metadata), /MX_PICKUP_DIRECT_S2_REQUIRED/);
  }
});

test('MX pickup requires both pickup text and the selected store in the collapsed summary', () => {
  const source = fs.readFileSync('flows/mx/dstGuestPickup.js', 'utf8')
    .replace(/^import .+;\r?\n/gm, '').replace(/^export /gm, '');
  const matches = vm.runInNewContext(source + '\nmatchesPickupSummary;');
  const notice = 'Te enviaremos un mensaje cuando ya puedas recogerlo';
  const address = '7, Dorcas, Miguel Hidalgo, Ciudad de M\u00e9xico';
  assert.equal(matches(notice, address), true);
  assert.equal(matches('Entrega a domicilio', address), false);
  assert.equal(matches(notice, address.replace('Dorcas', 'Bulevar Aeropuerto')), false);
  assert.equal(matches(notice, address.replace('7,', '17,')), false);
  assert.equal(matches(notice, ''), false);
  assert.equal(matches('', address), false);
});

test('only MX S2 delivery POST responses can prove the pickup or checkout update', () => {
  const source = fs.readFileSync('flows/mx/dstGuestPickup.js', 'utf8')
    .replace(/^import .+;\r?\n/gm, '').replace(/^export /gm, '');
  const write = vm.runInNewContext(source + '\nmxCartWrite;');
  const root = 'https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/mx/users/current/carts/current/';
  const response = (url, method='POST') => ({ url:() => url, request:() => ({ method:() => method }) });
  for (const path of ['deliverymodes/updateDeliveryEntriesStorePickup', 'checkout/update']) {
    const matches = write(path);
    assert.equal(matches(response(root + path + '?lang=es_MX')), true);
    assert.equal(matches(response(root + path, 'GET')), false);
    assert.equal(matches(response(root.replace('/mx/', '/co/') + path)), false);
    assert.equal(matches(response(root.replace('s2-', 's1-') + path)), false);
    assert.equal(matches(response(root + 'deliverymodes/update')), false);
  }
});
