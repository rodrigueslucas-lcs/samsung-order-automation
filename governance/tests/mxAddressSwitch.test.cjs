const test = require('node:test');
const assert = require('node:assert/strict');
const { unsavedDestination } = require('../../flows/mx/addressSwitch.cjs');

test('MX 43 repeated address keeps the validated postal lookup and changes the unsaved street', () => {
  const saved = Object.freeze({line1:'1000',line2:'Avenida Revolucion',postalCode:'01000'});
  assert.deepEqual(unsavedDestination(saved, 123456), {
    street:'QA AUTOMATION MX QST 123456',exteriorNumber:'1000',postalCode:'01000'
  });
  assert.notEqual(unsavedDestination({line1:'1000',formattedAddress:'AVENIDA REVOLUCION'}).street, 'Avenida Revolucion');
});

test('MX uses the normal destination for a distinct street and refuses unproven or duplicate input', () => {
  assert.equal(unsavedDestination({line1:'1000',line2:'QA AUTOMATION MX QST'}).street, 'Avenida Revolucion');
  assert.throws(() => unsavedDestination({}), /STREET_READBACK/);
  assert.throws(() => unsavedDestination({line1:'1000',line2:'Avenida Revolucion QA AUTOMATION MX QST 12'},12), /DISTINCT/);
});
