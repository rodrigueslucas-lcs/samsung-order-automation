# DST CO runtime corrections — 3 December 2026

Three automation failures were reproduced from actual S2 traces and corrected without changing official expected results or the protected MX WIP.

1. **Mobile notification:** SAM-24925 was blocked by the native closable notification overlay. The captured body is `ins-mobile-opt-in-reminder-body`; the existing handler recognised only `ins-web-opt-in-reminder-body`. The shared helper now accepts an explicit mobile option, selected only by DST mobile bootstrap. Its default desktop behaviour is unchanged. Native button/backdrop dismissal remains; unrelated dialogs are not dismissed and no DOM is removed by the test.
2. **Contact readiness:** after the overlay correction, the CO Contact route appeared before its dynamic schema. The trace records the Contact schema response starting at 86220.64 ms, taking 405.283 ms, with the native-field assertion expiring at 86849.623 ms: roughly 224 ms to render. DST now waits up to 30 seconds for the actual CO email field, preserving prefilled identity, all field readbacks and the Contact→Delivery transition. No sleep, reload, login retry or skipped Contact assertion was added.
3. **Shipping/Billing mode:** SAM-24885 reached a rendered saved-address form, but readiness waited on the hidden Material radio input. DST now proves a unique native input and its visible associated label, selects that label, checks the radio state, and then uses the existing Department readiness helper. The shared QST Shipping helper is unchanged. Both native Save controls remain unchecked and Shipping/Billing readbacks remain mandatory.

## Real execution

| SAM | Result after correction | Evidence |
| --- | --- | --- |
| SAM-24925 | **FAIL** | `test-results/dst/co/base_store/p1/1796299756799-149132/`: popup and Contact succeeded; Cart sticky passed; Checkout CTA failed the unchanged sticky/fixed requirement. This is not a waived or invented known-defect PASS. |
| SAM-24885 | **PASS** | `test-results/dst/co/base_store/p2/1796299900394-109872/`: actual Rewards text and hovered tooltip proved at Cart, Checkout and Payment after native Shipping/Billing entry. No payment/order submitted or profile saved. |

Earlier attempts remain retained at `1796298681602-103848` (mobile overlay), `1796299123357-70640` (Contact timing), and `1796299150447-79808` (hidden address radio). No successful scenario was rerun merely to raise coverage.

## Validation

- `node --test --test-concurrency=1 governance/tests/coNotificationReminder.test.cjs governance/tests/dstQuickWins.test.cjs governance/tests/coBuild160Readiness.test.cjs governance/tests/dstCoAddresses.test.cjs governance/tests/dstRewards.test.cjs`: **35 PASS, 0 FAIL, 0 SKIP**.
- Tests cover desktop/mobile native dismissal with/without button, unrelated-dialog preservation, delayed real Contact DOM with complete readbacks, hidden scoped Material radios and failed/missing readbacks. A test-fixture UTF-8 declaration was corrected before the final passing run; its intermediate failure was not counted as success.
- `npm run repo:architecture:validate`, `npm run qst:official:gate`, `npm run qst:steps:gate`: **PASS**.
- `DST_ENVIRONMENT=S2 npm run dst:co -- --store BASE_STORE --priority P1 --ids SAM-24925 --list`: **one official test discovered**, without E2E or renewal.
- The previous integral gate is historical, not a claim that a full business campaign ran after these changes. QST runtime was not reexecuted in this block.

The local matrix records execution separately from static implementation and preserves prior attempts. Official exports, runtime artifacts, authenticated sessions and the original five MX WIP files are excluded from publication. MX/PE EPP authentication was not retried by this work. No corporate remote was contacted.
