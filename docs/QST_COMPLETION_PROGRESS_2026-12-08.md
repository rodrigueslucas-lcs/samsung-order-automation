# QST completion — 2026-12-08

QST/P1 implementation and runtime are independent of DST/P2. The current QST
scope has 143 unique Critical SAMs; SAM-25006 remains a local exclusion pending
official reconciliation. Historical 144-row inventories remain preserved.

## Completed interface block

| Market / store | Implemented before | Implemented now | Official P1 |
|---|---:|---:|---:|
| MX Base Store | 13 | 17 | 30 |
| MX EPP | 4 | 4 | 7 |
| PE Base Store | 7 | 11 | 28 |
| PE EPP | 4 | 4 | 6 |
| CO Base Store | 9 | 11 | 28 |
| CO EPP | 4 | 4 | 6 |
| CL Base Store | 13 | 17 | 31 |
| CL EPP | 5 | 5 | 7 |
| Total | 59 | 73 | 143 |

Static coverage: **41.26% → 51.05%**. Remaining: 67 partial, two not
implemented, one local exclusion. DST/P2 remains **83/218 (38.07%)**.

- SAM-25001, SAM-25094, SAM-24911 and SAM-24821 now invoke the existing strict
  tooltip paint/stacking assertion. Control visibility or scrolling alone cannot
  satisfy the official expected result. Existing known-defect guards remain.
- SAM-24975 now validates actual hovered Rewards tooltip content independently
  on Cart, Checkout and Payment, reusing the existing DST business assertion.
- Real targeted S2 runs: **SAM-25001 MX PASS; SAM-25094 PE PASS; SAM-25065 PE PASS**. SAM-25065 PE also passed all three Rewards stages. SAM-24971 MX and SAM-24975 MX also passed in real S2 runs. Other changed SAMs are NOT_RUN at this checkpoint. Technical fixtures are not E2E.
- Historical Jenkins results remain 122 PASS / 1 FAIL / 12 BLOCKED / 8 NOT_RUN;
  these are historical results, not approval of the current revision.

- SAM-25065 PE and SAM-24794 CL reuse complete registered journeys with three-stage tooltip proofs and distinct QST reporting.
- SAM-24971 MX, SAM-25062 PE, SAM-24882 CO and SAM-24791 CL reuse the seven-clause Cart UI assertion, now in a suite-neutral business module. DST exports and strict tests remain compatible.

## Priority business cases — no false promotion

SAM-24892 CO Care+ has an observed native offer for the approved A34 and exact
plan P-GT-NCXCS0HV at 200,000 COP. The official export requires BC/PDP origin;
a cart-only service proof cannot substitute that clause. The new cart service adapter is bound as PARTIAL. It checks the approved quote, terms, linked plan, price delta, persistence, companion-product preservation and removal, then explicitly fails at the remaining BC/PDP origin gap. It cannot produce a cart-only official PASS.

SAM-24914 explicitly names ADDI in the detailed source. Its former generic
PSE/BackOffice/Kibana skip is replaced by a PARTIAL registered-checkout journey
that inspects ADDI and PSE separately and cannot pass without the missing
provider/order clauses. Operator PSE evidence does not prove ADDI availability.
No payment or successful-order claim is made from prerequisite inspection.

SAM-24915 CO and SAM-24825 CL require actual Rewards reservation and successful
order confirmation. Their approved minima are respectively one point and
50 CLP. No redemption or payment was performed in this block.

SAM-24803 CL retains the approved S23 Ultra / Galaxy Book3 Ultra / Otro GB
fixture. Current cart inspection exposed the native one-product service
restriction; the exact SKU quantity was normalized to one and the native questionnaire/device wizard was reached. The remaining model/capacity, quote and applied-service clauses are not yet proven.
The manual successful application remains separate from automated proof.

## Validation and execution

Focused inventory/reporting tests: 30 PASS. Shared tooltip/inventory tests:
37 PASS. Three-stage Rewards tooltip contract: one PASS, including rejection
of a static label without a rendered tooltip. Architecture, official scope and
business-step gates passed. Eight runner discoveries passed before this block;
the initial integral consolidation gate returned 2,154 PASS and one historical source-hash mismatch. Previous hashes are preserved in appended source revision records. The frozen 580382d consolidation subsequently passed: 2,163 governance, four executive reporting and 39 MX reporting tests. These are technical validations, not a full QST runtime campaign.

Future targeted commands (Git Bash, existing authenticated staging sessions):

```bash
MX_QST_ENVIRONMENT=S2 MX_QST_TARGET_IDS=SAM-24975 ALLOW_PAYMENT_SUBMIT=0 npm run qst:mx:base-store
CO_QST_ENVIRONMENT=S2 CO_QST_TARGET_IDS=SAM-24911 ALLOW_PAYMENT_SUBMIT=0 npm run qst:co:base-store
CL_QST_ENVIRONMENT=S2 CL_QST_TARGET_IDS=SAM-24821 ALLOW_PAYMENT_SUBMIT=0 npm run qst:cl
```

No complete campaign, new authentication, payment, order, CronJob, corporate
remote access or personal-session publication was performed. Original MX WIP
and internal source exports remain local and excluded from publication.

Additional runtime: SAM-24971 MX PASS; SAM-24975 MX PASS after the evidenced delivery binding correction.
Consolidated current runtime: 5 PASS / 0 FAIL / 0 BLOCKED / 138 NOT_RUN. The original SAM-24975 FAIL remains in runtime history.
The original failure trace is preserved locally. It shows a scheduled delivery
label containing nested Tooltip text and an external label.for radio.
The PO now accepts that exact native label suffix and proves the linked choice
is unique, enabled and checked. Existing Standard ETA requirements and
all timeouts remain unchanged. Its 23 focused regression tests passed; the
corrected SAM passed a new real S2 run on 580382d, including all three Rewards tooltip stages.

## Care+ native cart validation

The approved CO A34 / P-GT-NCXCS0HV cart leg passed a real targeted technical run: native quote 200,000 COP, quantity one, linked plan, cart price delta, separate reload persistence and confirmed native removal. The original companion product and quantities were preserved; the initial cart total was restored. This technical run is not an official SAM-24892 PASS because BC/PDP origin remains unproven.

Source readiness now awaits authenticated native cart data before deciding whether to add the approved SKU. Removal uses the observed service-specific button and confirmation dialog, preserving unrelated product controls. Sixteen focused Care/inventory/proposal tests passed. No payment, order or Rewards redemption was performed.

## Recycle and provider prerequisite continuation

SAM-24803 moved from NOT_IMPLEMENTED to PARTIAL. The shared CL flow passed a real S2 technical run through the approved Notebook/Samsung/Galaxy Book 3 Ultra 16 inch/Otro GB selection and confirmation. Native filter GETs are correlated by exact market, SKU, provider and selection step. The confirmation requires an approved test serial of 8–15 characters; none was supplied. Terms remain unchecked and Add remains disabled. Application, refund summary, persistence and removal cannot be claimed. No arbitrary serial or fixed refund was introduced.

A separate real CO technical inspection reached Payment using existing unsaved Shipping/Billing forms. PSE was offered; ADDI was absent from the visible native payment buttons. This is session/time-specific prerequisite evidence, not proof of a product defect or a successful payment SAM. The QST ADDI prerequisite now fills the same approved forms and waits for native methods before inspection. Rewards redemption was not performed.

Focused Recycle/Care/CO-address/inventory/proposal validation: 30 PASS, zero FAIL or skips. Current official implementation remains 70/143; full official runtime remains five PASS and 138 NOT_RUN. Partial technical probes are not added to that PASS count.

## Saved-address completion

SAM-24992 MX, SAM-25085 PE and SAM-24812 CL now select an existing saved Shipping address, match its native identity and full address text against authenticated persisted records, navigate to Payment through existing market transitions, and verify both backend destination and collapsed delivery summary. No profile or financial write is introduced. MX validates the actual saved postal code instead of borrowing the default new-address fixture.

The existing business helper is reused without changing DST default behavior; QST preparation and reporting remain market-owned. Missing or ambiguous saved data fails explicitly. Four new contracts plus twelve existing address regression tests passed; combined address/inventory/proposal validation passed 26 tests. New runtime results remain NOT_RUN until targeted execution. Current static coverage is 73/143 (51.05%); DST/P2 remains 83/218.

Targeted saved-address runtime: **SAM-25085 PE PASS** on 1d389f5 (2.0-minute test, 2.3-minute runner), with exact persisted destination and completed checkout transition. No profile write/payment/order. Current cumulative real results: **6 PASS / 0 FAIL / 0 BLOCKED / 137 NOT_RUN**; earlier SAM-24975 FAIL stays in history. MX/CL saved-address remain NOT_RUN.

Consolidation gate on the saved-address revision **1d389f5 passed: 2,172 governance, four executive reporting and 39 MX reporting tests, zero failures/skips**. Architecture, official scope, steps and runner discovery passed. Operator-authorized format-valid synthetic serial was subsequently accepted in the CL technical probe; application and removal were each observed, while the complete single-run adapter is being validated separately. No official CL PASS is inferred from those separate probes.
