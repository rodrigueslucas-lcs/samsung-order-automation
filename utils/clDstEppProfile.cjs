const contracts = require('./dstAddressContracts.cjs');
const root = 'https://stg2.shop.samsung.com/cl/multistore/alianzas/alianzas/';
const entry = { market: 'CL', store: 'EPP', id: 'SAM-24837' };

function assertScope(config, info, env = process.env) {
  contracts.requireProfileWrite(env);
  if (!info.title.startsWith(entry.id + ' ') || info.retry || config.market !== 'CL' ||
      config.program !== 'alianzas' || config.authSlot !== 'primary' || config.environment !== 'S2' ||
      config.rootUrl.href !== root || env.DST_ENVIRONMENT !== 'S2' || env.TEST_MARKET !== 'CL' ||
      env.TEST_STORE !== 'EPP' || env.TEST_SUITE !== 'DST' ||
      env.ALLOW_PAYMENT_SUBMIT === '1' || env.ALLOW_ORDER_SUBMIT === '1') {
    throw Error('CL_EPP_PROFILE_ALIANZAS_QA_ONLY');
  }
  return contracts.addressScope(config, entry).api + 'addresses';
}

function matches(row, fixture) {
  if (!/^QA AUTOMATION [A-Z]{6}$/.test(fixture.street)) return false;
  const parts = contracts.addressParts(row);
  return parts.includes(contracts.normalized(fixture.street)) && parts.includes(String(fixture.number));
}

function verifyState(baseline, payload, fixture, id) {
  const original = contracts.addresses(baseline);
  const rows = contracts.addresses(payload);
  const unchanged = original.every(record => rows.some(row => row.id === record.id &&
    ['line1','line2','town','postalCode','defaultAddress','defaultShippingAddress','defaultBillingAddress']
      .every(key => row[key] === record[key])));
  if (!unchanged) throw Error('CL_EPP_PROFILE_PREEXISTING_ADDRESS_CHANGED');
  const added = rows.filter(row => !original.some(record => record.id === row.id));
  if (!fixture) {
    if (added.length) throw Error('CL_EPP_PROFILE_RESTORATION_UNPROVEN');
    return;
  }
  if (added.length !== 1 || !/^[A-Za-z0-9_-]+$/.test(added[0].id) ||
      (id && added[0].id !== id) || !matches(added[0], fixture)) {
    throw Error('CL_EPP_PROFILE_UNIQUE_NEW_ADDRESS_REQUIRED');
  }
  return added[0].id;
}

// Grant at most one request per UI operation. Never edit or delete by position.
function writePermit(endpoint) {
  let plan = null;
  let deleted = false;
  return {
    arm(operation, id) {
      if (plan || deleted || !['create','edit','delete'].includes(operation) ||
          (operation === 'create' ? id !== undefined : !id || !/^[A-Za-z0-9_-]+$/.test(id))) {
        throw Error('CL_EPP_PROFILE_INVALID_WRITE_PLAN');
      }
      plan = { operation, target: id ? endpoint + '/' + id : endpoint };
    },
    allow(method, href) {
      const url = new URL(href);
      if (!plan || url.origin + url.pathname !== plan.target) return false;
      const methods = { create: ['POST'], edit: ['PUT', 'PATCH'], delete: ['DELETE'] };
      if (!methods[plan.operation].includes(method)) return false;
      deleted = plan.operation === 'delete';
      plan = null;
      return true;
    },
    deletionSent: () => deleted,
  };
}

module.exports = { root, entry, assertScope, matches, verifyState, writePermit };
