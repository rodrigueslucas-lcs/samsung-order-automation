# DST runtime resumption — 2–3 December 2026

## Coverage and actual execution

Static coverage remains **123 IMPLEMENTED / 94 PARTIAL / 134 NOT_IMPLEMENTED / 11 BLOCKED**, of 362 official scenarios. This campaign executed **21 distinct SAMs: 13 PASS, 5 FAIL, 3 BLOCKED**, using the latest reviewed result per SAM. Earlier failed attempts and historical pilot/Quick Wins evidence remain preserved. Of the 123 statically implemented scenarios, **102 remain NOT_VERIFIED**; static implementation is not functional approval.

The original eight Quick Wins now have **6 PASS, 1 FAIL, 1 BLOCKED**. No orders, payments, profile saves or CronJobs were submitted. No full campaign ran. QST results were not imported as DST PASS.

| Market | Store | Priority | SAM | Latest result |
| --- | --- | --- | --- | --- |
| CL | Base Store | Critical | SAM-24793 | PASS |
| CL | Base Store | Critical | SAM-24810 | PASS |
| CL | EPP | Critical | SAM-24841 | FAIL |
| CO | Base Store | Critical | SAM-24874 | FAIL |
| CO | Base Store | Critical | SAM-24882 | PASS |
| CO | Base Store | Critical | SAM-24899 | PASS |
| CO | Base Store | Critical | SAM-24911 | PASS |
| MX | Base Store | Critical | SAM-24963 | FAIL |
| MX | Base Store | Critical | SAM-24989 | PASS |
| MX | Base Store | Critical | SAM-25001 | FAIL |
| MX | Base Store | High | SAM-24973 | BLOCKED |
| PE | Base Store | Critical | SAM-25061 | BLOCKED |
| PE | Base Store | Critical | SAM-25062 | PASS |
| PE | Base Store | Critical | SAM-25065 | PASS |
| PE | Base Store | Critical | SAM-25085 | PASS |
| PE | Base Store | Critical | SAM-25087 | PASS |
| PE | Base Store | Critical | SAM-25089 | BLOCKED |
| PE | Base Store | Critical | SAM-25094 | PASS |
| PE | Base Store | High | SAM-25082 | PASS |
| PE | Base Store | High | SAM-25092 | PASS |
| PE | Base Store | High | SAM-25108 | FAIL |

## Proven corrections and limits

- Mobile identity bootstrap (`f1ad2fa`): the first PE SAM-25108 trace proved registered identity while the shared desktop profile control was hidden. DST temporarily exposes the desktop identity control in the same mobile context and restores its viewport in `finally`. Mobile UA/touch and strict sticky assertions remain unchanged. Its rerun reached Cart and Delivery: Cart sticky passed, Checkout CTA had no sticky/fixed ancestor and **still fails**. Evidence: `test-results/dst/resumption-2026-12-02/quickwins/pe/1796266941225/`.
- PE billing mode: existing accounts defaulted to a saved Billing address. The native billing-scoped **Nueva dirección** span label must be selected before location fields are available. A direct radio click was obstructed by the Material touch target; an unscoped text click matched the form heading too. The final helper uses the observed native label, proves radio selection, and retains all Shipping/Billing identity/location readbacks and the no-profile-save guard. **SAM-25087 passed** with the final correction: `test-results/dst/pe/base_store/p1/1796270573865-153204/`. Saved Address SAM-25085 also passed. SAM-25089 is not claimed validated by these passes.
- EPP product configuration: DST now reads the same existing approved programme-specific product fixture as the QST runner. Previously CL default SKU/PDP were unset despite an approved local product. Explicit operator overrides still win; strict programme/environment validation remains. No SKU, PLP or credential is invented. Unit/contract validation passed. CL EPP runtime was attempted but storefront rendering failed before product assertions; **this correction remains unproven end to end**.
- Rewards SAM-25065 passed the actual tooltip-text checks at Cart, Checkout and Payment, without payment submission: `test-results/dst/pe/base_store/p1/1796270387314-121416/`.

## Remaining failures and dependencies

- MX SAM-24973: native discount was zero and mandatory Savings absent. **BLOCKED on approved discount/voucher-eligible mass**; the official Savings assertion stays intact. Evidence: `test-results/dst/resumption-2026-12-02/quickwins/mx/1796268869646/`.
- PE SAM-25061: approved S2 PLP containing the existing product fixture is missing. The official export supplies no URL. A read-only probe of the existing observed navigation path on S2 returned 200 but no native product links. No Production access or guessed SKU/PLP was used. Request an approved S2 PLP and available selectable variant; facets also require native filter options.
- MX SAM-24963: DST searched the Home dropdown, which contained only account name/Logout. The existing corrected QST MyAccount PO instead uses `/mx/mypage/profile-setting`. DST must reconcile that route with **all eight** official options; the QST six-navigation subset cannot prove the DST Services clause. No unvalidated route patch or reduced assertion was published. Evidence: `test-results/dst/mx/base_store/p1/1796270930886-160272/`.
- CO SAM-24874: seven official account options were found; **Services was absent**. Keep FAIL; QST's smaller menu contract is insufficient to waive it. Evidence: `test-results/dst/co/base_store/p1/1796271270006-143244/`.
- MX SAM-25001: cart setup timed out awaiting the native current-cart response and showed a blank cart shell, before Back to Top validation. This is **FAIL with unresolved setup cause**, not a generic environment classification. The protected CartPage/MX WIP was not modified. Same MX artifact as above.
- CL EPP SAM-24841: bounded native GET rendering recovery ended with `EPP_COMMERCE_RENDER_FAILED`. Trace users/current responses were unavailable (HAR status -1). The raw and reviewed result remain **FAIL**; contemporaneous regional maintenance is supporting context, not proof that this specific rendering failure has no automation component. Evidence: `test-results/dst/cl/epp/p1/1796272087091-101752/`.
- PE SAM-25089: after a fresh independent session verification passed without renewal, one targeted retry stopped at **HTTP 503, SAP Commerce Cloud - Maintenance**, before login/checkout. Reviewed BLOCKED, raw Playwright failed, no skip. Trace archival also reported EBUSY; the raw local zip remains retained. Evidence: `test-results/dst/pe/base_store/p1/1796271976606-110560/`.

At **2026-12-03 04:28:44–46 UTC**, read-only public Commerce probes for **MX, PE, CO and CL all returned HTTP 503 with the exact SAP maintenance title**. Further business E2E was suspended on this new evidence. No repeated authentication was attempted in response. The other 102 implemented scenarios remain NOT_VERIFIED rather than being declared blocked or executed.

## Authentication, dashboard and lifecycle

The operator completed the pending Base FIRST challenges and SECOND QR approvals. All six Base identities and CO/CL EPP received positive verification during the campaign. All four Base bundles were subsequently published through the existing publishers/leases. A scoped EPP publishing check encountered a live keeper owner (BUSY); it did not prove expiry or justify duplicate recovery. Scheduled maintenance remained running.

Dashboard snapshot **2026-12-03 04:30:52 UTC**:

| Session | Dashboard health | Last positive verification UTC | Operation |
| --- | --- | --- | --- |
| MX Base FIRST | HEALTHY | 04:26:58 | IDLE |
| MX Base SECOND | STALE | 03:58:16 | VERIFYING |
| PE Base FIRST | HEALTHY | 04:26:56 | IDLE |
| CO Base FIRST | HEALTHY | 04:26:59 | IDLE |
| CO Base SECOND | HEALTHY | 04:13:02 | VERIFYING |
| CL Base FIRST | HEALTHY | 04:26:59 | IDLE |
| MX EPP | BLOCKED | Historical, 1 December | Programme verification-code gate |
| PE EPP | BLOCKED | Historical, 25 November | Samsung Account security block |
| CO EPP | HEALTHY | 04:25:40 | KEEP_ALIVE_OK |
| CL EPP | HEALTHY | 04:25:40 | KEEP_ALIVE_OK |

This distinguishes fresh/stale proof from activity and does not claim 8/8 continuously healthy. Dashboard generation was read-only and uses the same model as the published view. MX/PE EPP were **not authenticated again**. The exact external requests remain documented in `AUTH_EPP_PENDING_CLOSEOUT_2026-12-02.md`.

The subsequent process audit found **no native Base/EPP auth windows and no journalled isolated verifier remaining**; only the pre-existing shared PreQA2 browser was preserved. Live scheduled owner locks were not forcibly released. Each completed DST wrapper logged its own market lease release; personal and other-execution browsers were untouched. No structural auth review was repeated.

## Technical validation and publication

- Integral pre-resumption gate PASS: architecture/scope/steps/discovery; governance **1,990 PASS**, executive reporting **4 PASS**, MX reporting **39 PASS**, no failures/skips. This predates the narrow DST fixes; it is not a full business E2E campaign.
- Final focused regression: **41 PASS / 0 FAIL / 0 SKIP** covering PE addresses, EPP product configuration, Quick Wins and static-expansion contracts. Local HTML fixtures reproduce the covered radio, duplicate text and strict billing readback failure paths.
- Final architecture validation, official QST scope and business-step gates PASS; exact commands are recorded in the local evidence log.
- Existing static-expansion tests include targeted Playwright discovery and canonical/unique SAM ownership, without executing financial scenarios.
- The original five MX WIP hashes are unchanged. Internal coverage/export CSVs remain local and excluded from commits, together with sessions and all runtime artifacts.
- Previously published scoped fixes: `2a89520`, `f1ad2fa`. All twelve checked prior DST delivery commits are ancestors of origin: `24344554`, `d3145f5`, `0ae7ec0`, `799f8bf`, `961655f`, `294eddf`, `ed0e6f1`, `745806b`, `280bcc5`, `094ebcc`, `42889d9`, `9c146d1`.

## Resumption when S2 is available

Recheck the public Commerce maintenance prerequisite once; reuse a positively verified session and existing market lease. Validate PE Billing first, then CL EPP Cart UI/product configuration. Reconcile MX account navigation against all official options before rerun; investigate the MX blank-cart prerequisite from its retained trace. Do not repeat the missing-Services or strict-sticky failure without a new application/definition change, or Savings without eligible approved data.

Examples in Git Bash, **one command at a time** (normal runners retain auth/financial guards):

```bash
DST_ENVIRONMENT=S2 npm run dst:pe -- --store BASE_STORE --priority P1 --ids SAM-25089
DST_ENVIRONMENT=S2 CL_EPP_PROGRAM=alianzas npm run dst:cl -- --store EPP --priority P1 --ids SAM-24841
DST_ENVIRONMENT=S2 CO_EPP_PROGRAM=co_epp_agre npm run dst:co -- --store EPP --priority P1 --ids SAM-24931
```

After these prerequisites, continue the remaining implemented NOT_VERIFIED cases by market/store/functionality, P1 before P2, without a full campaign, payments or CronJobs. No new SAM implementation was started in this runtime block.
