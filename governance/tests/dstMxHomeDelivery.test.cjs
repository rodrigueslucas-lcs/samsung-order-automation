const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync('flows/mx/dstHomeDelivery.js', 'utf8')
  .replace(/^import .*;\r?\n/gm, '').replace(/export /g, '');
const matches = vm.runInNewContext(source + '\nmatchesDestination;');
const expected = {
  street: 'Avenida Revolucion', exteriorNumber: '1000', selectedColonia: 'San Angel',
  district: 'Alvaro Obregon', region: 'Ciudad de Mexico', postalCode: '01000',
};
const text = 'Avenida Revolución, 1000, San Ángel, Álvaro Obregón, Ciudad de México, 01000';

test('MX requires the full selected home address despite punctuation or accents', () => {
  assert.equal(matches(text, expected), true);
  for (const key of Object.keys(expected)) {
    assert.equal(matches(text, {...expected, [key]: ''}), false);
    assert.equal(matches(text, {...expected, [key]: 'Different'}), false);
  }
});

test('MX postcode must not double as an exterior number', () => {
  assert.equal(matches(text.replace(', 1000,', ', 10001,'), expected), false);
  assert.equal(matches(text.replace(', 1000,', ','), expected), false);
  assert.equal(matches(text.replace('01000', '01000A'), expected), false);
});
