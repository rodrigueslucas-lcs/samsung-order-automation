const { expect } = require('@playwright/test');
const contracts = require('./dstAddressContracts.cjs');

function addressMutationHeaders(headers) {
  // Browser HTTP/2 pseudo-headers cannot be passed to APIRequestContext's
  // HTTP transport. Keep native identity headers, discard transport metadata.
  return Object.fromEntries(Object.entries(headers).filter(([name, value]) =>
    typeof value === 'string' && !name.startsWith(':') &&
    !['host','content-length','connection','transfer-encoding'].includes(name.toLowerCase())));
}

function ownedAddressSession(page, reads, beforePayload, fixtures, matches, env = process.env, { timeoutMs = 30000 } = {}) {
  contracts.requireProfileWrite(env);
  const api = new URL(reads.scope.api);
  if (api.protocol !== 'https:' || !['s1-smb-api-cdn.ecom-stg.samsung.com','s2-smb-api-cdn.ecom-stg.samsung.com'].includes(api.hostname) || api.port || api.username || api.password || api.search || api.hash || !/^\/tokocommercewebservices\/v2\/[a-z0-9_]+\/users\/current\/$/.test(api.pathname)) throw Error('DST_OWNED_ADDRESS_API_SCOPE_INVALID');
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0 || timeoutMs > 30000) throw Error('DST_ADDRESS_PERSISTENCE_BOUND_INVALID');
  const baseline = contracts.addresses(beforePayload), protectedIds = new Set(baseline.map(row => row.id));
  if (!Array.isArray(fixtures) || !fixtures.length || typeof matches !== 'function') throw Error('DST_OWNED_ADDRESS_CONTRACT_REQUIRED');
  const owned = new Map();
  const find = payload => fixtures.map(fixture => contracts.addresses(payload).filter(row => !protectedIds.has(row.id) && matches(row, fixture)));
  return {
    async proveSaved() {
      let groups;
      await expect.poll(async () => {
        groups = find(await reads.read('addresses'));
        return groups.every(group => group.length === 1) && new Set(groups.map(group => group[0].id)).size === fixtures.length;
      }, { timeout: timeoutMs, message: 'Every independently saved address must persist under a new owned ID' }).toBe(true);
      const result = groups.map(group => group[0]);
      for (const row of result) owned.set(row.id, row);
      return result;
    },
    async requireRemoved(ids) {
      await expect.poll(async () => {
        const current = contracts.addresses(await reads.read('addresses'));
        return ids.every(id => !current.some(row => row.id === id));
      }, { timeout: timeoutMs, message: 'Native address deletion must persist, not only disappear from UI' }).toBe(true);
    },
    async cleanup() {
      contracts.requireProfileWrite(env);
      const current = contracts.addresses(await reads.read('addresses'));
      // Reconcile a partial native Save before cleanup. A new ID and a unique
      // exact fixture match are both mandatory; old account records are never
      // eligible, even if they share the same street or QA prefix.
      for (const group of find(current)) {
        if (group.length > 1) throw Error('DST_OWNED_ADDRESS_CLEANUP_AMBIGUOUS');
        if (group.length === 1) owned.set(group[0].id, group[0]);
      }
      for (const [id, expected] of owned) {
        if (protectedIds.has(id) || !/^[A-Za-z0-9_-]+$/.test(id)) throw Error('DST_OWNED_ADDRESS_CLEANUP_SCOPE_INVALID');
        const record = current.find(row => row.id === id);
        if (!record) continue;
        if (!contracts.sameAddress(record, expected) || !fixtures.some(fixture => matches(record, fixture))) throw Error('DST_OWNED_ADDRESS_CHANGED_OWNER');
        const request = reads.addressRequest();
        const url = new URL(request.url());
        if (request.method() !== 'GET' || url.origin + url.pathname !== reads.scope.api + 'addresses') throw Error('DST_OWNED_ADDRESS_NATIVE_IDENTITY_REQUIRED');
        let response;
        try { response = await page.context().request.delete(reads.scope.api + 'addresses/' + encodeURIComponent(id), {
          headers: addressMutationHeaders(await request.allHeaders()), maxRedirects: 0, failOnStatusCode: false, timeout: 30000,
        }); } catch { throw Error('DST_OWNED_ADDRESS_CLEANUP_TRANSPORT_FAILED'); }
        if (!response.ok()) throw Error('DST_OWNED_ADDRESS_CLEANUP_REJECTED'); // No DELETE retry.
      }
      await this.requireRemoved([...owned.keys()]);
      const after = contracts.addresses(await reads.read('addresses'));
      const sameOriginal = (left, right) => ['line1','line2','town','postalCode','defaultAddress','defaultShippingAddress','defaultBillingAddress'].every(key => left[key] === right[key]);
      if (baseline.some(row => !after.some(currentRow => currentRow.id === row.id && sameOriginal(currentRow, row)))) throw Error('DST_PREEXISTING_ADDRESS_CHANGED');
    },
  };
}

module.exports = { ownedAddressSession, addressMutationHeaders };
