# DST expansion and runtime evidence — 2026-12-07

Baseline: `f14b44f`. No payments, orders, CronJobs, authentication renewal or QST changes were performed in this round. The five pre-existing MX WIP files remain unchanged.

## Coverage

| Metric | Before | Current |
| --- | ---: | ---: |
| Official unique SAMs | 362 | 362 |
| Fully implemented (static) | 152 (41.99%) | 156 (43.09%) |
| Runtime PASS | 37 | 43 |
| Runtime FAIL | 9 | 12 |
| Runtime BLOCKED | 19 | 19 |
| Runtime NOT_VERIFIED | 297 | 288 |

The objective of 180 is not claimed. Missing native contracts, approved mass and external prerequisites remain explicit; partial or financial prerequisites are not counted as complete. Static implementation and functional approval are separate. The remaining 86 PARTIAL / 109 NOT_IMPLEMENTED cases were not reclassified from generic QST titles or incomplete prerequisites.

## Implemented block

- MX SAM-24970 and CO SAM-24881: canonical PLP → PDP → actual variant → native Add → persisted selected SKU. Reuses the existing catalog flow, requires an explicitly approved PLP, and remains NOT_VERIFIED.
- CO SAM-24906 / SAM-24947: distinct Shipping and Billing using the existing QST synthetic Carrera/Oficina fixture and its 114-number contract. Both forms are read back, both Save controls remain unchecked, and both collapsed Payment summaries must retain the distinct numbers. EPP preserves explicit marketing authorization and cannot copy Shipping over Billing. Both CO Billing cases subsequently completed actual PASS; their historical NOT_VERIFIED state is retained in the local matrix.

## Runtime fixes and results

- CO SAM-24883 PASS: the native input allows a maximum of 1000; the old global capacity of 10 was an incorrect automation prerequisite. Positive safe-integer/native capacity checks replace it.
- A late GET from the preceding document could report quantity 35 after a successful Add produced 36. Freshness now requires the new main-document commit and a request created afterward. Quantity changes await the exact native mutation ACK and submitted quantity before reloading; no mutation is replayed.
- CL Rewards waits for the actual native Billing dynamic schema before using Delivery controls. Existing Cart/Checkout/Payment text and tooltip assertions remain strict. The later trace proved enrollment true and native CL copy "Obtén 9.744 Puntos Samsung Rewards", while the old assertion accepted only "Gana". The observed wording is now accepted without weakening the required points/programme content or hovered tooltip. SAM-24794 subsequently passed all three stages in actual runtime.
- CL quantity and registered Rewards opt into the already reviewed exact native PREVENTA product; this is cart-only and does not place a preorder. QST defaults remain unchanged.

| SAM | Market / store | Latest actual result | Evidence directory |
| --- | --- | --- | --- |
| SAM-24883 | CO BASE_STORE | PASS | `test-results/dst/co/base_store/p1/1796683979097-50436` |
| SAM-24794 | CL BASE_STORE | PASS | `test-results/dst/cl/base_store/p1/1796685834167-60228` |
| SAM-24792 | CL BASE_STORE | FAIL | `test-results/dst/cl/base_store/p2/1796684098812-50436` |
| SAM-24863 | CL EPP | FAIL | `test-results/dst/cl/epp/p2/1796683287601-41096` |
| SAM-24843 | CL EPP | PASS | `test-results/dst/cl/epp/p2/1796683400384-41096` |
| SAM-25078 | PE BASE_STORE | FAIL | `test-results/dst/pe/base_store/p2/1796684400422-50436` |
| SAM-25042 | MX EPP | FAIL | `test-results/dst/mx/epp/p2/1796684725291-50436` |
| SAM-24906 | CO BASE_STORE | PASS | `test-results/dst/co/base_store/p2/1796685228212-3664` |
| SAM-24809 | CL BASE_STORE | PASS | `test-results/dst/cl/base_store/p2/1796685517861-5296` |
| SAM-24835 | CL BASE_STORE | FAIL | `test-results/dst/cl/base_store/p2/1796686054738-2532` |
| SAM-24947 | CO EPP | PASS | `test-results/dst/co/epp/p2/1796685560466-85864` |

11 unique SAMs, 17 actual attempts: 6 latest PASS / 5 latest FAIL. Retries are not additional coverage. All original failed Playwright attempts remain available.

## Investigation limits

- PE SAM-25078: the earlier real cart proof lacked VAT/IGV/IVA despite visible subtotal/savings/total. The latest attempt timed out navigating the approved PDP before reaching that assertion. This does not resolve or disprove the earlier VAT failure, and does not establish session expiry. No assertion was removed.
- MX SAM-25042: the latest attempt failed `EPP_COMMERCE_RENDER_FAILED` before reaching address validation. Earlier blank-cart trace included native JavaScript errors and connection resets; those alone do not establish an authentication or Samsung product defect. No speculative CartPage/WIP patch was made.
- CL SAM-24792: the new attempt acknowledged both native quantity mutations, then failed obtaining the next cart GET after document replacement. No third identical attempt is scheduled.
- CL SAM-24794: automation wording mismatch resolved; exact native enrollment true and observed "Obtén" copy documented. Actual Cart/Checkout/Payment text and hovered tooltip passed after correction.
- CL EPP SAM-24863: `EPP_TOOLTIP_TRIGGER_NOT_AVAILABLE`; no artificial tooltip, SKU substitution or broad known-defect quarantine was added.
- WMC/PreQA2 health could not connect to the existing CDP endpoint within its existing 7000 ms bound. No WMC login or browser was opened.
- Public home GETs returned HTTP 200 for MX/PE/CO/CL without a maintenance marker. This proves only delivery of the storefront shell, not API health or authenticated business readiness.
- PE/CO EPP authentication was not retried by this task. The normal keeper later proved that session healthy, enabling a successful nonfinancial Billing runtime. PE activation remains unresolved.

## Remaining expansion prerequisites

- Saved-address and switch scenarios: a causally selected address, Payment → native Edit, changed address/mode and final readback; checking only the mode is insufficient.
- Care+, trade-in, add-ons: approved eligible product/plan, observed native addition and persisted service linkage/delete contract; generic service visibility is insufficient.
- BC outside MX: authenticated reachable CDP plus native PDP price/colour/variant contract; adding directly from a BC card is insufficient.
- Google feeds: official Samsung endpoint and actual response protocol.
- Financial/order/review/tracking cases: explicit future execution authorization and complete official causal order/back-office criteria; existing order lookup cannot replace a new order.
- Login/isolation: genuine independent identity transitions; reusing an already authenticated state does not prove a fresh login.
- Broad mobile/desktop UI cases: official detailed visual criteria beyond generic page smoke checks.

## Consolidated coverage by market / store / source priority

| Market | Store | Priority | Implemented / total | PASS | FAIL | BLOCKED | NOT_VERIFIED |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: |
| CL | Base Store | Critical | 18/31 | 6 | 0 | 2 | 23 |
| CL | Base Store | High | 7/22 | 2 | 2 | 0 | 18 |
| CL | EPP | Critical | 5/7 | 0 | 0 | 1 | 6 |
| CL | EPP | High | 12/29 | 1 | 1 | 3 | 24 |
| CO | Base Store | Critical | 17/28 | 5 | 2 | 0 | 21 |
| CO | Base Store | High | 8/26 | 2 | 0 | 2 | 22 |
| CO | EPP | Critical | 4/6 | 1 | 0 | 2 | 3 |
| CO | EPP | High | 9/29 | 6 | 0 | 0 | 23 |
| MX | Base Store | Critical | 16/30 | 6 | 2 | 0 | 22 |
| MX | Base Store | High | 7/26 | 0 | 1 | 2 | 23 |
| MX | EPP | Assign Priority | 0/1 | 0 | 0 | 0 | 1 |
| MX | EPP | Critical | 5/7 | 2 | 0 | 2 | 3 |
| MX | EPP | High | 7/28 | 2 | 2 | 1 | 23 |
| PE | Base Store | Critical | 13/28 | 7 | 0 | 1 | 20 |
| PE | Base Store | High | 11/27 | 3 | 2 | 3 | 19 |
| PE | EPP | Critical | 5/6 | 0 | 0 | 0 | 6 |
| PE | EPP | High | 12/31 | 0 | 0 | 0 | 31 |

Raw priority remains 143 Critical, 218 High and one Assign Priority. The historical 144-P1 discrepancy is retained.

## Technical validation

Focused groups: cart freshness/quantity/contracts 39 PASS; Rewards/address readiness 21 PASS; CL preorder policy 4 PASS; CO addresses 11 PASS. These are technical tests, not additional business PASS. Canonical discovery PASS. Final affected-component suite: 66 PASS, zero failures/skips. Final architecture validation PASS. Integral refactor gate PASS: 2100 governance, 4 Executive reporting and 39 MX runtime/reporting tests; official scope, business-step and discovery gates passed.

## Future targeted commands

Use one market/account/cart at a time; existing lease and session guards remain mandatory. No payment/order flags are needed.

```bash
DST_ENVIRONMENT=S2 BROWSER_MODE=headed npm run dst:mx -- --store BASE_STORE --priority P2 --ids SAM-24970
DST_ENVIRONMENT=S2 BROWSER_MODE=headed npm run dst:co -- --store BASE_STORE --priority P2 --ids SAM-24881,SAM-24906
DST_ENVIRONMENT=S2 BROWSER_MODE=headed npm run dst:co -- --store EPP --priority P2 --ids SAM-24947
```

Catalog cases also require the approved existing `DST_MX_PLP_URL` / `DST_CO_PLP_URL`. Execute CO EPP only while its existing session remains verified. Required marketing opt-in still needs the explicit previously approved QA setting `CO_EPP_ALLOW_PRIMARY_MARKETING=1`. Internal matrix and raw Zephyr exports remain local and are excluded from publication.

CO SAM-24906 completed actual runtime PASS in `test-results/dst/co/base_store/p2/1796685228212-3664`: both independent forms and Payment summaries proved; no financial submission. The local coverage matrix preserves this new evidence.

Historical normal keep-alive snapshots on December 7 (23:13/23:14 UTC) reported Base Store 6/6 HEALTHY and EPP MX/CO/CL KEEP_ALIVE_OK; PE remains CORPORATE_ACTIVATION_REQUIRED. CO EPP was recovered by the existing keeper, not a new login started by this task. Its newly available session is eligible for a targeted nonfinancial check; initial external-blocker evidence remains historical.

Additional runtime proof: CO EPP SAM-24947 PASS at `test-results/dst/co/epp/p2/1796685560466-85864`; CL checkout summary SAM-24809 PASS at `test-results/dst/cl/base_store/p2/1796685517861-5296`; CL registered Rewards SAM-24794 PASS at `test-results/dst/cl/base_store/p1/1796685834167-60228`.

CL SAM-24835 initially failed before sticky validation because the reused QST preparation awaited its desktop-only profile control at mobile width. A DST-only cart fixture wrapper now temporarily exposes that existing control and always restores the mobile viewport before the sticky action. Mobile UA/touch/context remain intact, including failure paths. The focused native DOM suite passed 15 tests; actual sticky revalidation is tracked separately. No QST bootstrap selector was changed.

Final CL sticky revalidation reached both business pages after the bootstrap correction: Cart sticky passed; Checkout failed because its actual payment-navigation control has no sticky/fixed ancestor. Evidence: `test-results/dst/cl/base_store/p2/1796686054738-2532`. This remains FAIL; no ordinary CTA was accepted as sticky. Screenshot and native computed-position failure are retained. No identical rerun is scheduled.

PE VAT historical native cart readback reports `totalTax.value=837.31 PEN`, while the cart UI lacks the VAT row. The more recent PDP navigation failure does not supersede that evidence or prove session expiry.

December 8 resumption: all completed evidence above remains historical and valid for its execution time. Current keeper snapshots report Base Store UNPROVEN (last recorded check 07:17 UTC), and an EPP cycle with CO HUMAN_REQUIRED / other markets VERIFYING (11:34 UTC). Those snapshots do not prove current expiry or readiness. No old PASS is reclassified from current auth state; no duplicate refresh has been started.
