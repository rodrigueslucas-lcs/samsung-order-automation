# DST MX Rewards: native Shipping mode — 3 December 2026

SAM-24974 reached actual Rewards on Cart and Checkout, then failed before Payment. Evidence: `test-results/dst/mx/base_store/p2/1796300326839-147352/`. Its trace contains the native `addressOptionShipping=NEW_ADDRESS` control and postal field. The adapter used an immediate visible-radio count: absence during dynamic rendering silently skipped mode selection, after which the existing PO's postal-field recovery ended on a blank page. This does not prove a session-expiry or product outage.

The DST-only `selectMxRewardsShipping` helper now requires one native Shipping radio, waits for its observed visible Material label, selects natively, proves checked state and requires the postal field before calling the existing PO. The optional count and forced check were removed. No QST PO, postcode data, official Rewards tooltip requirement, Payment transition or protected MX WIP changed. No order/payment/profile save is authorised.

Validation:

- `node --test --test-concurrency=1 governance/tests/dstRewards.test.cjs governance/tests/dstMxAddresses.test.cjs`: **13 PASS, 0 FAIL, 0 SKIP**.
- After strengthening the delayed-DOM fixture: `node --test governance/tests/dstRewards.test.cjs`: **7 PASS, 0 FAIL, 0 SKIP**. These overlap the previous set and are not 20 distinct tests.
- The real local HTML fixture delays the Material radio, keeps its input hidden, selects its visible label and exposes the postal field only after native selection. Missing native mode fails before address entry/Payment; tooltip failures at any stage still fail.
- Architecture, official scope and QST business-step gates: **PASS**.

At this component closeout, the one targeted post-fix rerun was queued behind a live scheduled regional keeper lease. No test had started, no lock was forced and no duplicate recovery was opened. **This technical validation is not a new functional PASS.** The latest completed SAM result remained FAIL; consult `DST_RUNTIME_CONTINUATION_2026-12-03.md` for the final queued-run outcome and consolidated coverage. No full campaign or corporate-remote operation occurred.
