import { expect, test } from '@playwright/test';
import { randomInt } from 'node:crypto';
import { withDstEpp, dstEppConfiguration } from './dstEppContext';
import reads from '../../utils/dstAddressContracts.cjs';
import writes from '../../utils/dstOwnedAddressWrites.cjs';
import session from '../../utils/eppSession.cjs';
import server from '../../utils/eppServerProof.cjs';
import evidence from '../../reporting/evidence/evidenceContext';

export async function runEppProfile(browser, info, contract, Profile, fixture, firstNumber, secondNumber) {
  const { market } = contract.entry;
  const route = contract.root + 'mypage/profile-setting';
  contract.assertScope(dstEppConfiguration(market), info);
  await withDstEpp(browser, info, market, contract.entry.id, async ({ page, config, acceptedDeletes }) => {
    const endpoint = contract.assertScope(config, info);
    const profile = new Profile(page, { origin: config.rootUrl.origin, market: market.toLowerCase(), addressApiUrl: endpoint });
    const marker = () => Array.from({ length: 6 }, () => String.fromCharCode(65 + randomInt(26))).join('');
    const created = { ...profile.qaAddress(marker(), fixture), number: firstNumber };
    const edited = { ...created, street: profile.qaMarker + ' ' + marker(), number: secondNumber };
    const expectedEmail = session.getPrimaryEppCredentials(config).email;
    const identity = server.watchEppServerProof(page.context(), config, { expectedEmail });
    const observer = reads.watchAddressReads(page, config, contract.entry);
    let permit;
    const requireOwnedProfile = async () => {
      await identity.settle();
      if (!identity.accepted() || page.url() !== route) throw Error(`BLOCKED: ${market}_EPP_PROFILE_QA_IDENTITY_REQUIRED`);
    };
    const guard = async requestRoute => {
      const request = requestRoute.request();
      if (['GET','HEAD','OPTIONS'].includes(request.method())) return requestRoute.fallback();
      if (!identity.accepted() || page.url() !== route || !permit?.allow(request.method(), request.url(), request)) {
        return requestRoute.abort('blockedbyclient');
      }
      return requestRoute.fallback();
    };
    const target = /\/addresses(?:\/|[?]|$)/;
    let cleanup, failure;
    try {
      await page.route(target, guard);
      await page.goto(route, { waitUntil: 'domcontentloaded' });
      await profile.openAddressManagement();
      const read = () => observer.read('addresses');
      const baseline = reads.addresses(await read());
      permit = contract.writePermit(endpoint, baseline, acceptedDeletes);
      await requireOwnedProfile();
      const fixtures = [created, edited];
      if (created.street === edited.street || baseline.some(row => fixtures.some(item =>
        [row.line1, row.line2].some(value => reads.normalized(value).includes(reads.normalized(item.street)))))) {
        throw Error(`${market}_EPP_PROFILE_MARKER_CONFLICT`);
      }
      let ownedId;
      // Recheck ownership inside the cleanup read as well. An intervening
      // replacement with the same QA marker must never qualify for DELETE.
      const owned = writes.ownedAddressSession(page, observer, baseline, fixtures,
        (row, fixture) => row.id === ownedId && contract.matches(row, fixture));
      cleanup = async () => {
        await requireOwnedProfile();
        const current = reads.addresses(await read());
        const added = current.filter(row => !baseline.some(old => old.id === row.id));
        if (!added.length) return contract.verifyState(baseline, current);
        const fixture = fixtures.find(item => contract.matches(added[0], item));
        if (!fixture) throw Error(`${market}_EPP_PROFILE_CLEANUP_OWNERSHIP_UNPROVEN`);
        ownedId = contract.verifyState(baseline, current, fixture, ownedId);
        await owned.cleanup();
        contract.verifyState(baseline, await read());
      };
      await test.step('Add one QA address and prove its newly assigned ID', async () => {
        permit.arm('create');
        await profile.createQaAddress(created);
        ownedId = contract.verifyState(baseline, await read(), created);
      });
      await test.step('Edit only the created record and verify its persisted street and number', async () => {
        await requireOwnedProfile();
        permit.arm('edit', ownedId);
        await profile.editQaAddress(created.street, edited);
        contract.verifyState(baseline, await read(), edited, ownedId);
      });
      await test.step('Delete the owned record and prove original addresses are intact', async () => {
        await requireOwnedProfile();
        permit.arm('delete', ownedId);
        await profile.deleteQaAddress(edited.street);
        if (!permit.deletionSent()) throw Error(`${market}_EPP_PROFILE_DELETE_UNPROVEN`);
        await owned.requireRemoved([ownedId]);
        contract.verifyState(baseline, await read());
      });
      evidence.recordBusinessEvidence(info, { market, suite: 'DST', store: 'EPP',
        zephyrId: contract.entry.id, addressCreated: true, sameIdEdited: true, originalListRestored: true });
    } catch (error) {
      failure = error;
      throw error;
    } finally {
      try {
        // Never repeat a DELETE that may have reached the server.
        if (failure && cleanup && !permit.deletionSent()) {
          permit = undefined; // No further browser writes during guarded API cleanup.
          await cleanup();
        }
      } catch (error) {
        throw new AggregateError([failure, error], `${market}_EPP_PROFILE_CLEANUP_RECONCILIATION_REQUIRED`);
      } finally {
        identity.stop();
        observer.stop();
        await page.unroute(target, guard);
      }
    }
  });
}
