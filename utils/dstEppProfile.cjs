const contracts = require('./dstAddressContracts.cjs');

function eppProfileContract(market, id, program, scopeError) {
  const root = `https://stg2.shop.samsung.com/${market.toLowerCase()}/multistore/${program}/${program}/`;
  const entry = { market, store: 'EPP', id };

  function assertScope(config, info, env = process.env) {
    contracts.requireProfileWrite(env);
    if (!info.title.startsWith(entry.id + ' ') || info.retry || info.repeatEachIndex || config.market !== market ||
        config.program !== program || config.authSlot !== 'primary' || config.environment !== 'S2' ||
        config.rootUrl.href !== root || env.DST_ENVIRONMENT !== 'S2' || env.TEST_MARKET !== market ||
        env.TEST_STORE !== 'EPP' || env.TEST_SUITE !== 'DST' ||
        env.ALLOW_PAYMENT_SUBMIT === '1' || env.ALLOW_ORDER_SUBMIT === '1') {
      throw Error(scopeError);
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
    if (!unchanged) throw Error(`${market}_EPP_PROFILE_PREEXISTING_ADDRESS_CHANGED`);
    const added = rows.filter(row => !original.some(record => record.id === row.id));
    if (!fixture) {
      if (added.length) throw Error(`${market}_EPP_PROFILE_RESTORATION_UNPROVEN`);
      return;
    }
    if (added.length !== 1 || !/^[A-Za-z0-9_-]+$/.test(added[0].id) ||
        (id && added[0].id !== id) || !matches(added[0], fixture)) {
      throw Error(`${market}_EPP_PROFILE_UNIQUE_NEW_ADDRESS_REQUIRED`);
    }
    return added[0].id;
  }

  // Grant at most one request per UI operation. Never edit or delete by position.
  function writePermit(endpoint, baseline = [], acceptedDeletes) {
    const protectedIds = new Set(contracts.addresses(baseline).map(row => row.id));
    let phase = 'create', editedId;
    let plan = null;
    let deleted = false;
    return {
      arm(operation, id) {
        if (plan || deleted || operation !== phase || protectedIds.has(id) ||
            (operation === 'delete' && editedId !== id) ||
            (operation === 'create' ? id !== undefined : typeof id !== 'string' || !/^[A-Za-z0-9_-]+$/.test(id))) {
          throw Error(`${market}_EPP_PROFILE_INVALID_WRITE_PLAN`);
        }
        if (operation === 'edit') editedId = id;
        plan = { operation, target: id ? endpoint + '/' + id : endpoint };
      },
      allow(method, href, request) {
        const url = new URL(href);
        if (!plan || url.origin + url.pathname !== plan.target) return false;
        const methods = { create: ['POST'], edit: ['PUT', 'PATCH'], delete: ['DELETE'] };
        if (!methods[plan.operation].includes(method)) return false;
        deleted = plan.operation === 'delete';
        if (deleted && acceptedDeletes) {
          if (!request || request.method() !== method || request.url() !== href) {
            deleted = false;
            return false;
          }
          acceptedDeletes.add(request);
        }
        phase = plan.operation === 'create' ? 'edit' : 'delete';
        plan = null;
        return true;
      },
      deletionSent: () => deleted,
    };
  }

  return { root, entry, assertScope, matches, verifyState, writePermit };
}

// Also validate the submitted shipping form before allowing a dialog write.
// The outer permit binds the endpoint, operation sequence and new address ID.
function dialogProfileContract(...args) {
  const { matches, verifyState } = require('./dstBaseProfile.cjs');
  const contract = eppProfileContract(...args);
  function matchesWrite(method, endpoint, href, body, fixture) {
    if (!fixture || !body || body.shippingAddress !== true || !matches(body, fixture)) return false;
    const url = new URL(href);
    const target = url.origin + url.pathname;
    if (method === 'POST') return target === endpoint && !body.id && !body.addressId;
    const id = body.id ?? body.addressId;
    return method === 'PATCH' && typeof id === 'string' && /^[A-Za-z0-9_-]+$/.test(id) &&
      target === endpoint + '/' + id && [body.id, body.addressId].every(value => !value || value === id);
  }
  return { ...contract, matches, verifyState, matchesWrite };
}

module.exports = { eppProfileContract, dialogProfileContract };
