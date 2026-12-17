const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync('flows/smb/dstQuickWinAssertions.js', 'utf8')
  .replace(/^import .*;\r?$/gm, '').replace(/export (?=(?:async )?function)/g, '');
const readMxIva = vm.runInNewContext(source + '\nreadMxIva');

test('MX cart reads the displayed tax separately from the VAT-inclusive total', () => {
  assert.equal(readMxIva('Subtotal\n$11,999.00\nAhorros totales\n- $1,999.00\nIVA\n$1,379.31\nTotal con IVA\n$10,000.00'), 1379.31);
  assert.equal(readMxIva('IVA $0.00'), 0);
});
test('MX cart rejects missing, malformed or ambiguous tax lines', () => {
  for (const text of ['Total con IVA\n$10,000.00', 'IVA\n$123.456', 'IVA $20.00\nIVA $20.00', 'IVA\nTotal con IVA\n$12.34']) {
    assert.throws(() => readMxIva(text), /DST_MX_IVA_LABEL_OR_AMOUNT_MISSING/);
  }
});
