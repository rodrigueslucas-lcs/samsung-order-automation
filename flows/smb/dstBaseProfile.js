import { expect, test } from '@playwright/test';
import { randomInt } from 'node:crypto';
import contracts from '../../utils/dstAddressContracts.cjs';
import writes from '../../utils/dstOwnedAddressWrites.cjs';
import profile from '../../utils/dstBaseProfile.cjs';
import evidence from '../../reporting/evidence/evidenceContext';

export async function chooseProfileOption(page, dialog, key, name) {
  const selector = dialog.locator('mat-select[formcontrolname="' + key + '"]');
  // Colombia renders the municipality control before the department's
  // options arrive. Re-open a closed menu only, never toggle an open list.
  const option = page.getByRole('option', { name });
  await expect.poll(async () => {
    if (await option.isVisible()) return true;
    if (await selector.isEnabled() && await selector.getAttribute('aria-expanded') === 'false') {
      await selector.click({ timeout: 5000 });
    }
    return option.isVisible();
  }, { timeout: 30000, intervals: [500, 1000, 2500], message: 'Missing address option for ' + key }).toBe(true);
  await option.click();
  await expect(selector).toContainText(name);
}

const fixture = number => ({
  street: 'QA AUTOMATION ' + Array.from({length:6}, () => String.fromCharCode(65 + randomInt(26))).join(''),
  number,
});

export async function writeDialog(page, item, existing, fillAddress, arm) {
  const dialog = page.locator('app-address-form-dialog:visible');
  await expect(dialog).toBeVisible({ timeout:30000 });
  const field = key => dialog.locator('input[formcontrolname="' + key + '"]');
  const street = field('line2');
  const number = field('line1');
  if (existing) {
    await expect(street).toHaveValue(existing.street);
    await expect(number).toHaveValue(existing.number);
  } else {
    await expect(street).toBeEmpty();
    await expect(number).toBeEmpty();
    for (const [key, value] of [['firstName', 'Cliente'], ['lastName', 'Prueba']]) {
      const input = field(key);
      await expect(input).toBeVisible();
      // Registered shoppers can have names supplied by Samsung Account.
      // Preserve the fixed values and keep them out of assertion messages.
      if (await input.isEditable()) await input.fill(value);
      await expect.poll(async () => Boolean((await input.inputValue()).trim()), {
        message: 'Address requires a populated ' + key, timeout: 15000,
      }).toBe(true);
    }
    await fillAddress(page, dialog);
  }
  await street.fill(item.street);
  await number.fill(item.number);
  await number.press('Tab');
  await expect(street).toHaveValue(item.street);
  await expect(number).toHaveValue(item.number);
  await expect(dialog.locator('[formcontrolname="defaultAddress"] input:checked')).toHaveCount(0);
  const save = dialog.getByRole('button', { name: /^(Guardar|Actualizar|Save|Update)$/i });
  await expect(save).toBeEnabled();
  await arm();
  await save.click();
  await expect(dialog).toBeHidden({ timeout:30000 });
}

export async function runBaseProfile(page, info, config, auth, slot, fillAddress) {
  const { entry, account, endpoint, route } = profile.profileScope(config, info, slot);
  if (!auth.hasAuthState()) throw Error('BLOCKED: DST_BASE_PROFILE_VERIFIED_FIRST_REQUIRED');
  const expected = profile.expectedIdentity(entry.market);
  const created = fixture('1000'), edited = fixture('1001');
  const observer = contracts.watchAddressReads(page, config, entry);
  const read = () => observer.read('addresses');
  let nativeUser, permit, cleanup, failure;
  const observe = request => {
    if (request.method() !== 'GET') return;
    const url = new URL(request.url());
    if (url.origin + url.pathname === account) nativeUser = request;
  };
  const requireOwner = async () => {
    if (!nativeUser || page.url() !== route) throw Error('BLOCKED: DST_BASE_PROFILE_QA_IDENTITY_REQUIRED');
    const response = await page.context().request.fetch(nativeUser, { method:'GET', maxRedirects:0, timeout:30000 })
      .catch(() => { throw Error('DST_BASE_PROFILE_IDENTITY_READ_FAILED'); });
    try {
      if (response.status() !== 200 || !profile.isOwner(await response.json(), expected)) {
        throw Error('BLOCKED: DST_BASE_PROFILE_QA_IDENTITY_REQUIRED');
      }
    } finally { await response.dispose(); }
  };
  // Route before loading the session. No browser write can pass until the
  // native current user, address list, exact modal and write phase agree.
  const paths = /\/(?:addresses|submitOrder|placeOrder|orders)(?:\/|[?]|$)/i;
  const guard = async intercepted => {
    const request = intercepted.request();
    if (['GET','OPTIONS','HEAD'].includes(request.method())) return intercepted.fallback();
    let payload;
    try { payload = request.postDataJSON(); } catch { /* fail closed below */ }
    if (page.url() !== route || !permit?.allow(request.method(), request.url(), payload)) {
      return intercepted.abort('blockedbyclient');
    }
    return intercepted.fallback();
  };
  try {
    await page.route(paths, guard);
    await auth.installPersistedBrowserState(page.context(), page);
    await auth.validateAuthenticatedSession(page);
    await page.keyboard.press('Escape');
    page.on('request', observe);
    await page.goto(route, { waitUntil:'domcontentloaded', timeout:60000 });
    await expect(page).toHaveURL(route);
    const addressProfile = page.locator('app-address-profile:visible');
    const add = addressProfile.locator('button[data-an-la="address:add"]:visible');
    await expect(add).toBeVisible({ timeout:60000 });
    const baseline = contracts.addresses(await read());
    await requireOwner();
    const fixtures = [created, edited];
    if (created.street === edited.street || baseline.some(row => fixtures.some(item =>
      [row.line1, row.line2].some(value => contracts.normalized(value).includes(contracts.normalized(item.street)))))) {
      throw Error('DST_BASE_PROFILE_MARKER_CONFLICT');
    }
    permit = profile.writePermit(endpoint, baseline);
    let id;
    const owned = writes.ownedAddressSession(page, observer, baseline, fixtures,
      (row, item) => row.id === id && profile.matches(row, item));
    // S2 shows just two records initially. The edit control's immediate
    // ancestors contain only actions, the address is a sibling in the same li.
    const cards = addressProfile.locator('app-address-cards:visible');
    const card = item => cards.locator('li.address__card:visible').filter({ hasText:item.street });
    const showSaved = async item => {
      const more = cards.locator('button[data-an-la="address:view more"]:visible');
      await expect(card(item).or(more).first()).toBeVisible({ timeout:30000 });
      if (await more.isVisible()) await more.click();
      await expect(card(item)).toBeVisible({ timeout:30000 });
    };
    cleanup = async () => {
      await requireOwner();
      const current = contracts.addresses(await read());
      const added = current.filter(row => !baseline.some(original => original.id === row.id));
      if (!added.length) return profile.verifyState(baseline, current);
      const item = fixtures.find(candidate => profile.matches(added[0], candidate));
      if (!item) throw Error('DST_BASE_PROFILE_CLEANUP_UNPROVEN');
      id = profile.verifyState(baseline, current, item, id);
      await owned.cleanup();
      profile.verifyState(baseline, await read());
    };
    await test.step('Create a QA shipping address in My Profile and prove its new ID', async () => {
      await add.click();
      await writeDialog(page, created, null, fillAddress, async () => {
        await requireOwner();
        profile.verifyState(baseline, await read());
        permit.arm('create', undefined, created);
      });
      await showSaved(created);
      id = profile.verifyState(baseline, await read(), created);
    });
    await test.step('Update that address, retaining its ID and every prior record', async () => {
      await card(created).locator('button[data-an-la="address:edit"]').click();
      await writeDialog(page, edited, created, fillAddress, async () => {
        await requireOwner();
        profile.verifyState(baseline, await read(), created, id);
        permit.arm('edit', id, edited);
      });
      await showSaved(edited);
      profile.verifyState(baseline, await read(), edited, id);
    });
    await test.step('Delete only the edited row through My Profile and prove restoration', async () => {
      await card(edited).locator('button[data-an-la="address:delete"]').click();
      const confirm = page.getByRole('dialog').locator('button[data-an-la="delete address:delete"]:visible');
      await expect(confirm).toBeEnabled();
      await requireOwner();
      profile.verifyState(baseline, await read(), edited, id);
      permit.arm('delete', id);
      await confirm.click();
      await expect(card(edited)).toHaveCount(0, { timeout:30000 });
      if (!permit.deletionSent()) throw Error('DST_BASE_PROFILE_DELETE_UNPROVEN');
      await owned.requireRemoved([id]);
      profile.verifyState(baseline, await read());
    });
    evidence.recordBusinessEvidence(info, { ...entry, zephyrId:entry.id, suite:'DST', environment:'S2',
      originalListRestored:true, sameIdEdited:true, addressCreated:true });
  } catch (error) {
    failure = error;
    throw error;
  } finally {
    try {
      if (failure && cleanup && permit.creationSent() && !permit.deletionSent()) {
        permit = undefined;
        await cleanup();
      }
    } catch (error) {
      throw new AggregateError([failure, error], 'DST_BASE_PROFILE_CLEANUP_RECONCILIATION_REQUIRED');
    } finally {
      observer.stop();
      page.off('request', observe);
      await page.unroute(paths, guard);
    }
  }
}
