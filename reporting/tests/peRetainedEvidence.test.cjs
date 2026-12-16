const test = require('node:test');
const assert = require('node:assert/strict');
const { renderTestEvidence } = require('../executive-v3/generateExecutiveV3.cjs');
const { checkRetainedPayment, hasVisibleTextPixels } = require('../evidence/pePaymentEvidence.cjs');
const { defects, rejectionMessage } = require('../../utils/pePaymentDefects.cjs');
const { PNG } = require('playwright-core/lib/utilsBundle');
const execution = { market: 'PE', environment: 'S2/STG2', buildUrl: 'http://localhost/job/PE/23/' };
const media = [
  {name:'video',path:'blank.webm'}, {name:'screenshot',path:'blank.png'},
  {name:'trace',path:'trace.zip'},
];
for (const d of defects.filter(d => d.code === 601)) {
  test(d.id + ' differentiates the retained attempt from a live rejection', () => {
    const row = { samId:d.id, status:'SKIPPED-BLOCKED', blockedReason:'Error: '+rejectionMessage(d,true), attachments:media };
    const html = renderTestEvidence(execution, row);
    assert.doesNotMatch(html, /blank\.(png|webm)/);
    assert.match(html, /No verified historical media/);
    assert.match(html, /Open Playwright/);
    assert.match(renderTestEvidence(execution, {...row,status:'FAIL'}), /blank.webm/);
    assert.match(renderTestEvidence({...execution,market:'CO'}, row), /blank.webm/);
    const linked = renderTestEvidence(execution, {...row,attachments:[...media,
      {name:'Historical screenshot · PE S2',path:'original.jpg'},
      {name:'Historical video · PE S2',path:'original.webm'}]});
    assert.match(linked, /Historical Screenshot/);
    assert.match(linked, /Historical Video/);
    assert.doesNotMatch(linked, /blank\.(png|webm)/);
  });
}
test('a new attempt cannot inherit the original video', async () => {
  const error = Object.assign(Error('held'),{retained:{signature:'PE_S2_SAFETYPAY_601',source:'observed-order-unreconciled',registeredAt:'later'}});
  const info = { title:'SAM-25097 @qst',annotations:[] };
  await assert.rejects(checkRetainedPayment({assertNoKnownRejection(){throw error;}},info),e=>e===error);
  assert.deepEqual(info.annotations,[]);
});
test('rejects a white frame and prioritizes the native alert over teardown', () => {
  const white = new PNG({width:640,height:360});
  white.data.fill(255);
  assert.equal(hasVisibleTextPixels(PNG.sync.write(white)), false);
  const html = renderTestEvidence(execution,{attachments:[...media,{name:'Checkout error screenshot',path:'alert.png'}]});
  assert.match(html,/alert.png/);
  assert.doesNotMatch(html,/blank.png/);
});
