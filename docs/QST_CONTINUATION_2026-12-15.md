# QST continuation from f0bf94d

Baseline: QST/P1 99/143 IMPLEMENTED; 36 PASS, 3 FAIL, 1 BLOCKED,
103 NOT_RUN. DST/P2 stays 83/218; its tracking is independent.

## First functional block

CO S2 canonical PASS: SAM-24874, SAM-24882, SAM-24898, SAM-24902,
SAM-24904, SAM-24905, SAM-24909. CL S2 canonical PASS: SAM-24790.
No payment, Rewards redemption or profile persistence was enabled.

Evidence directories below `test-results/qst-priority/continuation-20261215/`:

- `co-1797336451852`: account menu and all seven Cart UI clauses, 2 PASS.
- `co-1797336629802`: five checkout/address cases, 5 PASS.
- `cl-1797337089958`: PDP Add PASS; Cart UI raw FAIL preserved.

CL uses existing configured payment SKU `SM-S928BZKKLTL` for these generic
product/cart cases. Its real native Add succeeded. The Cart UI failure is
the shared helper expecting a service-specific accessible image; its trace
instead shows a focusable summary information trigger with decorative inline
`icon-info` SVG. A scoped correction and live revalidation are in progress.
The existing Rewards tooltip-text and mobile sticky defects remain separate.

These executions include the existing shared working tree. Suspended Summary/
Address edits and the five protected MX WIPs are preserved and not attributed
to this delivery. The tracking merger only consumes actually executed results;
the unselected NOT_RUN entries in targeted runner reports never erase prior PASS.

## Payment and environment prerequisites

- PayPal SAM-25004 PASS/order MX261214-79068806 and confirmed-attempt journal
  preserved. Published code contains automatic login, native plan selection,
  single approval and receipt validation. Full unassisted runtime remains a
  separate acceptance item; discovery is not proof of autonomy. Protected buyer
  credentials/state are ignored locally and tracing is disabled for this spec.
- Cash MX A06: native current product response still reports all four variants
  out of stock. No purchase attempted with it.
- Authenticated PreQA2 catalogue exposed S25+ `SM-S936BDBMLTM`; its S2 native
  product response proves stock 98/price 10,000 MXN. The same response exposes
  variant `SM-S936BDBLLTM`, stock 998/price 6,000 MXN. These are observed data,
  not an invented SKU or automatic fallback. Cash checkout eligibility is the
  next prerequisite; the official ceiling remains 10,001 MXN.
- Keep-alive completed all six Base Store identities READY/published at
  2026-12-15 12:05:36 UTC. Existing sessions reused; no duplicate refresh started.
  PreQA2 health proved fresh navigation PASS in all four market lanes.
- Raw HTTP parking redirects without `getcookie` are not an outage or expiry
  diagnosis. After the normal bootstrap S1/S2 returned 200; initial SPA shells
  alone are not considered complete storefront readiness.
- Fresh automatic BackOffice S2 login was rejected with native HTTP 200 and
  `Location` containing `login_error`. Its submitted username/password exactly
  match the approved local runtime configuration; no stale environment override
  exists. No password value was recorded, no automatic credential retry made,
  and no previously approved BackOffice business case rerun. Detailed cause
  remains unproven; Kibana health currently reports APP_NOT_PROVEN.

## Local commands

```bash
MX_QST_ENVIRONMENT=S2 MX_QST_TARGET_IDS=SAM-25004 MX_QST_HEADLESS=0 ALLOW_PAYMENT_SUBMIT=1 npm run qst:mx:base-store
```

The confirmed PayPal journal deliberately refuses another purchase. A new
autonomy purchase requires reconciliation of that known confirmed attempt and
a separately authorized attempt; the existing approved order is never discarded.

First completed-report merge: 99 IMPLEMENTED; 44 PASS, 4 FAIL, 1 BLOCKED, 94 NOT_RUN. This includes the original CL Cart UI failure, pending the ongoing corrected block's final report. PayPal runtime files are Git-ignored, owned by the current Windows user and have no Everyone/Authenticated Users/Builtin Users ACL grants. No credential values were inspected in logs or published.

## CL runtime closure

Native focusable summary information trigger is now supported only for CL Base Store. All seven Cart UI clauses and the strict tooltip stacking/Back to Top interaction remain required. Canonical runs cl-1797337365878 (five PASS) and cl-1797339212738 (SAM-24821 PASS) resolve the two automation selector failures, retaining their raw FAIL history. Newly validated CL cases: SAM-24790, SAM-24791, SAM-24808, SAM-24810, SAM-24815, SAM-24816, SAM-24821. No existing Rewards/sticky defect was waived.

Consolidated QST: 99/143 IMPLEMENTED, 50 PASS, 3 FAIL, 1 BLOCKED, 89 NOT_RUN. P2 remains 83/218 implemented. These are separate implementation and functional indicators. Focused CL/cart/tooltip tests passed; official scope, business-step and repository architecture gates passed. No order or payment was submitted by these CL cases. Suspended owner-spec WIP remains unstaged.

## PayPal autonomy and credential isolation

The original SAM-25004 functional PASS and order MX261214-79068806 remain unchanged. A separate autonomy dimension records raw canonical failures and never downgrades or fabricates the original result.

A synthetic-secret experiment proved that `trace:off` does not prevent credential values appearing in Playwright Test fill-step titles. Buyer sign-in now runs in a plain Node process with API debugging disabled, no Test reporter/trace/video, protected ignored credentials/state, and constant-only status output. The test worker never fills or receives buyer credentials. Automatic failure screenshots/video are disabled for this spec; the explicit Samsung confirmation screenshot remains.

Real isolated sign-in completed READY automatically. Native protected dashboard GET 200 plus visible sign-out proves reuse; its current Spanish template has no heading role. Negative regression rejects URL/HTTP alone, hidden sign-out, sign-in route and Production. Synthetic isolated entry also proved that no dummy secret reaches parent Test step metadata.

Canonical autonomy attempts:
- mx-paypal-autonomy-1797339632468: failed in the overly strict dashboard verifier, before merchant initiation.
- mx-paypal-autonomy-1797340299400: buyer READY; stopped at required product-condition acknowledgement, before merchant initiation. The approved test purchase now explicitly handles this native condition.
- mx-paypal-autonomy-1797340529913: reached the existing provider handoff automatically, but no payment-plan control appeared. No approval was recorded. Read-only reopening of the SAME pending handoff returned `/pay/generic-error`, without login fields. Cause of the initial provider failure remains unproven; no new merchant attempt or approval was issued during inspection.

The new private journal stays PROVIDER_PENDING and blocks another purchase. Original confirmed journal is retained in a protected ignored archive. No new order is confirmed in this round. Full autonomous end-to-end success remains NOT PROVEN; do not interpret automatic buyer READY as a PayPal TC PASS.

Local commands (Git Bash):
```bash
node scripts/paypal-sandbox-session.cjs
MX_QST_ENVIRONMENT=S2 MX_QST_TARGET_IDS=SAM-25004 MX_QST_HEADLESS=0 ALLOW_PAYMENT_SUBMIT=1 npm run qst:mx:base-store
```
The first command only verifies/signs in to the approved sandbox buyer. The second is the canonical destructive TC; it intentionally refuses to purchase while the pending journal is unresolved. Do not delete that guard or resubmit blindly. All browser contexts owned by these attempts close through finally; existing authentication/keep-alive profiles remain intact.

## Reusable PayPal journal lifecycle

A confirmed journal with approval, confirmation timestamp and matching MX order ID is eligible for a fresh explicitly opted-in S2 execution. At the next native checkout submission, the previous record is preserved under `playwright/.auth/paypal-attempt-history/` before a new exclusive attempt is created. Unresolved, malformed or incomplete records remain blocked; no automatic release based on generic-error is permitted. The canonical spec reports a journal precondition as skipped/blocked instead of a product FAIL. The original functional PASS remains separate. Local pending attempts require provider and Samsung reconciliation before release; no local journal is modified by this repository change.

### Protected operator reconciliation (MX S2 only)

Inspect the current journal without printing provider URLs, tokens or buyer credentials:

```bash
node scripts/reconcile-mx-paypal-attempt.cjs --status
```

If an unapproved SUBMITTING/PROVIDER_PENDING attempt is independently verified as terminal and unpaid by the provider, with no finalized Samsung order from that attempt, and no process is still using it, an operator may explicitly reconcile the exact timestamp printed by the status command. Preserve the actual evidence files locally; use their short non-secret references in the command:

```bash
node scripts/reconcile-mx-paypal-attempt.cjs --reconcile-unapproved --attempt-at "<exact at>" --provider-evidence "<provider evidence ref>" --commerce-evidence "<Samsung evidence ref>" --confirm-no-active-run --confirm-provider-terminal-unpaid --confirm-commerce-no-final-order
```

These flags are human attestations; the CLI does not query the provider or Samsung or verify the evidence contents. A generic-error page or absent order ID alone is insufficient. Approval-submitting, observed-order, confirmed, malformed and mismatched attempts cannot be released by this command. The active record is archived with its original state plus reconciliation metadata before the active slot is released. No payment is submitted by this CLI.

## QST-only functional continuation after b94f818

The four EPP PDP consumers (MX SAM-25021, PE SAM-25113, CO SAM-24930, CL SAM-24840) now require the existing native PLP-to-configured-variant path, exactly as their detailed official steps prescribe. The shared flow rejects a missing PLP before any registered-cart cleanup. Other Cart/Checkout consumers retain direct PDP setup. Five consumer/fail-before-mutation contract tests and four individual discovery checks passed; scope/business-step/architecture gates passed. No P2 implementation or runtime status was changed.

New canonical autonomous MX PASS: SAM-24972 quantity, SAM-24985 warranty, SAM-24988 Checkout, SAM-24999 invalid address (mx-1797341301412, 4 PASS); SAM-24964 GNB and SAM-24968 PLP facets (mx-1797354977643, 2 PASS). Existing PreQA2 lanes were reused and health passed four fresh navigations without authentication renewal. CL EPP SAM-24851 also passed (2026-12-15T17-03-21-370Z-28272). CL EPP SAM-24841 raw FAIL is a missing service-specific image selector; real Cart DOM instead proves the same focusable native summary icon as CL Base. A strictly scoped fix is undergoing focused revalidation. Its associated historical issue is not used to hide this selector failure.

Current implementation remains 99/143 (69.23%). New results are actual SAM outcomes, never the technical/discovery counts. PayPal's approved functional PASS/order remain unchanged; autonomy is tracked separately. The skip in the operator command is the unresolved PROVIDER_PENDING attempt protection, not a PayPal assertion bypass. Parallel commits eb4cc8f and d1e73f4 are preserved; the operator confirmed their work has ended. No unresolved attempt will be cleared merely to make a command run.

## Consolidated functional checkpoint (15 December, continuation)

QST/P1: 99/143 fully implemented; 64 unique functional PASS, 5 FAIL, 1 BLOCKED and 73 NOT_RUN. P2 remains frozen at 83/218. Fourteen additional unique PASS after b94f818: MX Base SAM-24964, SAM-24968, SAM-24969 (existing exact official-SAM PreQA evidence reconciled, no rerun), SAM-24972, SAM-24985, SAM-24988, SAM-24999; MX EPP SAM-25022, SAM-25034, SAM-25044; CO Base SAM-24886; CL Base SAM-24814; CL EPP SAM-24841 and SAM-24851. Among all 64 PASS, 55 have documented autonomous execution, four are assisted and five retain reconciliation/controlled-execution limitations. 79 unique SAMs remain before 143 PASS.

CL EPP SAM-24841 now passed the canonical rerun after the native focusable SVG information-icon correction; its original selector FAIL remains in history. SAM-24819 still FAIL: after native Payment/Edit, the new-address radio was absent and Delivery exposed only billing controls. Three distinct traces are preserved; no timeout increase, fabricated address or relaxed destination assertion. This is not classified as an environment defect without further evidence.

Four official EPP PDP paths now include PLP; MX SAM-25020 and CO SAM-24929 prove actual PLP filtering rather than substitute PDP variants. Approved programme PLP URLs are not configured, so these six cases retain NOT_RUN with explicit prerequisites. No PASS is inferred from discovery.

Technical consolidation: broad governance run 2,329 PASS / 6 FAIL. Three failures concern suspended pre-existing AddressJourney WIP; one owner-source hash assertion compares the working tree including protected WIP rather than publication. The CL Cart mock and obsolete PayPal partial-plan failures were corrected; targeted follow-up checks are recorded separately. Executive reporting 4/4 and MX reporting 39/39 passed. Publication requires owner hashes against the index and preservation of the five MX WIP hashes; the broad working-tree gate is not claimed green.

PayPal SAM-25004 remains PASS with MX261214-79068806. The pending autonomy attempt is still PROVIDER_PENDING with a preliminary reference, not proof of a submitted final order. A generic provider error and absent approval do not establish terminal-unpaid status. No automatic guard deletion or duplicate purchase was performed. The existing local command and evidence-based reconciliation command above remain applicable; protected runtime credentials are not part of this commit.

## Native Care+ correction and continued functional validation

SAM-24794 CL registered Rewards copy passed without redeeming points (cl-1797358475199). SAM-24879 CO native PreQA PLP facet passed (co-1797358851624). SAM-24804 CL Care+ initially failed only because the rendered delete button is Eliminar Servicios Adicionales in S2. The exact S2 label was corrected while S1 retains its existing label; five focused regression tests passed. Canonical rerun cl-1797359030599 passed, including exact product-to-plan linkage, quantity one, positive service price, total increment and persisted readback after reload. No order was placed and no Rewards redeemed.

SAM-24910 CO raw FAIL is DST_APPROVED_DISTINCT_SHIPPING_FIXTURE_REQUIRED: the selected saved destination equals the configured new-address fixture, so the intended switching path cannot be proved with that pair. No new arbitrary address was fabricated and the raw failure remains available. SAM-24819 retains its raw failure at missing new-address radio after Edit. Its QST-only adapter now distinguishes address Edit from carrier/profile Edit and proves the persisted saved destination before Edit plus every changed destination field afterwards; it never claims PASS without both checkpoints. The shared suspended AddressJourney WIP is not part of this publication.

Consolidated after these results: 99/143 IMPLEMENTED (69.23%); 67 unique PASS, 6 FAIL, 1 BLOCKED, 69 NOT_RUN. 58 PASS have autonomous execution evidence, four are assisted and five retain controlled/reconciliation limitations. 76 unique SAMs remain before 143 PASS. The three additional PASS after 10e1ffc are SAM-24794, SAM-24879 and SAM-24804. Financial guards and all historical results remain intact.

## Owned address lifecycle checkpoint

Canonical SAM-25056 PE and SAM-24785 CL both passed create/edit/delete of run-specific QA addresses, without changing existing records (pe-profile-1797359127732 and cl-profile-1797359283757). QST remains 99/143 implemented; current consolidation is 69 unique PASS, 7 FAIL, 2 BLOCKED, 65 NOT_RUN. The distinct-destination prerequisite of CO SAM-24910 is classified BLOCKED while its original Playwright failed result remains unchanged in history and artifacts.

SAM-25086 PE first failed because its generated QA street contained the hyphen in SAM-25086. Native checkout explicitly rejected special characters. The QA marker now replaces that hyphen with a space; the official ID, approved geography, identity and numeric house data are unchanged. CL SAM-24813's trace independently captured the exact native street pattern and invalid marker, explaining the disabled Billing Save control; the original failure is preserved. Regression checks prove the old marker violates the captured native pattern and the new independent Shipping/Billing markers satisfy it.

The second PE Save run (pe-profile-1797360040315) reached Payment with both saved destinations but failed cleanup: APIRequestContext.delete rejected the native HTTP/2 :authority header before transmission. Mutation-header reuse now removes pseudo-headers and transport metadata while preserving native identity. Exact market/API scope, baseline protection, ownership, unique new IDs and persisted deletion checks remain mandatory. Seventeen focused Save/owned-cleanup tests passed, including pseudo-header rejection and identity preservation through the actual cleanup path. Two records belonging exclusively to that failed PE attempt are queued for exact reconciliation under the normal lease; no new PE Save is allowed until that reconciliation succeeds. This technical repair does not convert the SAM to PASS before canonical revalidation.

These shared-helper fixes support the active QST consumers; DST/P2 scope, implementation count and execution history remain frozen. No financial submission or session renewal was performed. The final working-tree gate remains subject to the previously documented suspended WIP failures; no green integral gate is claimed.

## Native summary and address continuation

Current QST-only consolidation: 101/143 IMPLEMENTED (70.63%); 79 unique functional PASS, 7 FAIL, 1 BLOCKED and 56 NOT_RUN. DST/P2 remains frozen at 83/218. PASS provenance: 68 canonical autonomous, four assisted and seven controlled/reconciliation results; 64 official SAMs still lack functional PASS.

New canonical PASS after the previous checkpoint: MX SAM-24991; PE SAM-25086 and SAM-25064; CO SAM-24903, SAM-24910 and SAM-24899; CL SAM-24793 and SAM-24797. Fresh controlled read-only proofs also validate CL SAM-24826 against an existing approved order and CO SAM-24919 against the existing confirmed guest fixture; neither generated another purchase. Historical failures remain in runtimeHistory.

The native Summary clauses are completed for PE SAM-25064, CO SAM-24899 and CL SAM-24793. MX SAM-24989 now ends at its official Checkout Summary scope and compares IVA against the same native cart; its final canonical rerun is pending the existing authentication owner. Its previous raw FAIL is preserved. PE SAM-25061 was corrected from IMPLEMENTED to PARTIAL because the existing direct-PDP prefix does not implement the official PLP/variant path. No selector or approved mass was invented to inflate coverage.

CO SAM-24910 now selects an existing distinct saved destination, scopes Edit to the native address, and selects an eligible Home offer in every native delivery group. The default continuation of other consumers is unchanged. Its canonical PASS evidence is co-1797375253377. Summary evidence: pe-1797374398515, co-1797374573052 and cl-1797374646534; CL BOGO: cl-1797376049439, all below test-results/qst-priority/continuation-20261215.

PE owned-save cleanup was reconciled before canonical rerun; SAM-25086 passed with both destinations and cleanup. CL SAM-24813 still fails because Billing Save remains disabled even with valid marker text; it was not forced. The active PayPal attempt remains protected PROVIDER_PENDING. Its original approved PASS is unchanged; no new PayPal order was created.

Focused native-selection/completeness tests: 9 PASS. Official scope and business-step gates PASS. Full publication validation will be recorded separately; the unrelated AddressJourney WIP and five MX WIP files remain local. No P2 expansion, payment, order submission, auth renewal or CronJob was performed in this block.

## Historical checkpoint before the PDP evidence review

QST only: 102/143 IMPLEMENTED (71.33%); 80 unique functional PASS, 6 FAIL, 5 BLOCKED and 52 NOT_RUN. There are 63 remaining SAMs before 143 functional PASS. DST/P2 remains frozen at 83/218. Compared with b94f818: implementation 99→102 and functional PASS 50→80. Four Summary cases were completed (SAM-24989, SAM-25064, SAM-24899, SAM-24793); PE SAM-25061 was honestly downgraded to PARTIAL for the missing official PLP/variant path.

PASS provenance is 69 canonical autonomous, four assisted and seven controlled/reconciliation proofs. New canonical MX Summary PASS: mx-1797376248508. The old Summary failures remain in history.

| Market | Store | Official | Implemented | PASS | FAIL | BLOCKED | NOT_RUN |
|---|---|---:|---:|---:|---:|---:|---:|
| MX | BASE_STORE | 30 | 19 | 18 | 1 | 0 | 11 |
| MX | EPP | 7 | 5 | 3 | 0 | 0 | 4 |
| PE | BASE_STORE | 28 | 17 | 15 | 1 | 1 | 11 |
| PE | EPP | 6 | 5 | 0 | 0 | 0 | 6 |
| CO | BASE_STORE | 28 | 21 | 20 | 0 | 1 | 7 |
| CO | EPP | 6 | 6 | 2 | 1 | 1 | 2 |
| CL | BASE_STORE | 31 | 23 | 18 | 3 | 1 | 9 |
| CL | EPP | 7 | 6 | 4 | 0 | 1 | 2 |

PE SAM-25068 retains its original raw FAIL. Native trace proves a clean cart followed by only SM-S931BDBLLTP quantity 1, PEN3490, with no giveAway entry: a currently eligible BOGO promotion/fixture is missing. Functional status is BLOCKED. CL EPP SAM-24840 is BLOCKED before cart mutation because the approved EPP PLP is not configured; raw Playwright FAIL is retained. Read-only discovery using the existing runner fixture proved CL EPP commerce READY but found no eligible programme PLP link; no route was invented. CO Back to Top SAM-24911 and SAM-24952 preserve their explicit S2 quarantines. Two S1 SAM-24911 attempts stopped at native sold-out PDPs (default refrigerator and existing approved A34); these results are retained separately from the S2 quarantine.

The exact b2957d6 publication tree passed the complete static/discovery gate: 2346 governance tests, four Executive and 39 MX reporting tests. A detached checkout was used to preserve unrelated working-tree AddressJourney changes; it contains no copied credentials or sessions. The Desktop attach tool could not register it; review path: C:/Users/lucas.afonso/.codex/worktrees/qst-publication-20261215/samsung-order-automation. No full campaign was run.

Published functional implementation: b2957d6. Targeted authentication corrections: 855f942, validated separately by 153 focused tests. PE FIRST completed fresh real verification, automatic dedicated-browser closure and a subsequent HEALTHY/READY Jenkins publication cycle. CO SECOND became HEALTHY in the subsequent regional cycle. MX EPP is not declared healthy; its latest recovery remains under investigation. The PayPal original approved PASS/order remains intact, while its later PROVIDER_PENDING intent stays protected: the read-only existing-token visit still returned generic-error without terminal unpaid proof. No additional PayPal purchase was generated.

## Current QST checkpoint after the PDP evidence review

QST has 103/143 implemented (72.03%), 39 partial and one local exclusion. There are 79 current functional passes (68 autonomous, four assisted, seven controlled), six failures, five blocked and 53 not run. There are 64 remaining to 143. PE Base Store now has 18 implemented. CL Base Store has 17 current passes and ten not run. The other counts in the previous table are unchanged. DST/P2 remains at 83/218.

Use the individual Zephyr step, preconditions and expected result together. A prerequisite that a page is accessible does not itself require navigation. Direct PDP setup remains valid when the case allows it. Do not infer mandatory detours from the title or a shared helper.

For SAM-25061, the PE workbook (PE_QST_34, H32 through J32) and the 30 November Zephyr export (step 3300669) both specify selecting a product from the PLP, choosing the PDP variant and adding it to the cart. The result requires the product in the cart. Neither requires changing to a different SKU. The historical Jenkins PE build 14 at c812a8757 opened the PDP directly. Its raw pass is retained. The corrected implementation has no full live result yet.

SAM-24790 has the same step (3300379). Its direct PDP pass in cl-1797337089958 is preserved in runtimeHistory and excluded from current homologation. The corrected Base Store journeys require a listing containing the configured SKU in PE_QST_PLP_URL or CL_QST_PLP_URL. Neither was configured during review. The same choice applies to the four EPP cases SAM-25021, SAM-25113, SAM-24930 and SAM-24840 using their existing programme PLPs. No new live pass was inferred from local fixtures or discovery.

## S2 PDP and cart verification after operator approval

This checkpoint supersedes the listing requirement above for these six S2 cases only. The operator approved direct PDP entry in place of the initial listing click. The flow checks product identity before explicitly selecting a variant, using native Add and checking the intended SKU in the cart. Cases testing the listing itself still require that listing. S1 retains the original navigation. These six cases do not require order submission.

| SAM | S2 store | Functional outcome | Local evidence |
| --- | --- | --- | --- |
| 25061 | PE Base Store | PASS | test-results/qst-priority/pdp-s2-1797386702999/PE/runtime-summary.json |
| 24790 | CL Base Store | PASS | test-results/qst-priority/pdp-s2-1797386702999/CL/runtime-summary.json |
| 24840 | CL EPP | PASS after verified session recovery | test-results/epp/cl/s2/2026-12-16T02-15-30-748Z-68912/results.json |
| 25021 | MX EPP | PASS after programme access recovered | test-results/epp/mx/s2/2026-12-16T03-45-14-090Z-77284/results.json |
| 25113 | PE EPP | BLOCKED at programme access gate | test-results/epp/pe/s2/2026-12-16T02-05-42-096Z-75432/results.json |
| 24930 | CO EPP | BLOCKED at activation, Samsung Account blocked subsequent recovery | test-results/epp/co/s2/2026-12-16T02-02-22-915Z-72100/results.json |

The three original blocked runs retain raw Playwright failures. MX EPP initially stopped at programme access (test-results/epp/mx/s2/2026-12-16T02-00-27-689Z-2252/results.json). After the scheduled verification at 03:38 UTC, SAM-25021 ran autonomously on 7b0e709 and proved variant selection and cart contents (02-cart-validation). No payment was submitted. No unsuccessful prerequisite is counted as a product test pass. The initial Base Store failures remain under test-results/qst-priority/pdp-s2-1797386425670. CL EPP manual CAPTCHA was a prerequisite to the autonomous spec.

At this checkpoint QST has 103 fully implemented of 143, 39 partial and one exclusion. Unique functional results increased from 79 to 82 PASS (71 autonomous, four assisted, seven controlled), six FAIL, seven BLOCKED and 48 NOT_RUN. 61 remain without PASS. The intersection of fully implemented and functional PASS is 80. Two operator-approved Rewards results remain separate from implementation completeness. DST stays frozen at 83/218 P2.

Jenkins Base Store S2 runs before c0dadf0 and e626d80 were MX #30 (25 passed, four failed), PE #17 (21 passed, seven failed), CO #22 (19 passed, eight failed, one blocked) and CL #19 (22 passed, six failed, three blocked). These build results count executions and do not replace historical SAM evidence. The fixes cover S2 PDP readiness, native MX credit-only UPP selection and CL cart isolation. Unreconciled payment submissions must not be repeated.

## S2 Base Store follow-up, 16 December

These were filtered official P1 jobs. Previously approved cases were included only to check a failing build or a changed flow. The 16 results below measure the executed specs. A successful spec may cover only part of a Zephyr case.

| Jenkins build | PASS | FAIL | Evidence and disposition |
| --- | ---: | ---: | --- |
| [PE 18](http://localhost:8080/job/Samsung-SMB-PE/18/) | 3 | 0 | 25061, 25065, 25090. The last spec does not close the order. |
| [CO 23](http://localhost:8080/job/Samsung-SMB-CO/23/) | 4 | 0 | 24875, 24879, 24880 and 24901. PreQA2 worked again. 24880 still lacks full variant evidence. 24901 passed checkout. |
| [CL 20](http://localhost:8080/job/Samsung-SMB-CL/20/) | 1 | 5 | 24790 passed. 24812 and 24819 passed in subsequent isolated runs. 24803, 24813 and 24825 remain red in this build. |
| [MX 31](http://localhost:8080/job/Samsung-SMB-MX/31/) | 1 | 2 | 25002 confirmed a registered card order. 24969 offered stock alerts. 25010 stopped before submitting a guest order. |

Use the archived test-results/jenkins/{market}-qst-targeted/runtime-summary.json in each job. Earlier full-suite results are retained under the corresponding {market}-qst directory of each previous build.

### Confirmed changes

- SAM-24812 passed in test-results/qst-priority/saved-s2-1797388974688/CL/runtime-summary.json. The saved ID, address lines, home mode and rendered payment panel were proven. Source published in 1988e38.
- SAM-24819 passed in test-results/qst-priority/edit-s2-1797390498154/CL/runtime-summary.json. After editing, the old home radio remained checked. Selecting a distinct offered standard home mode triggered the native delivery update. The new address persisted and appeared on checkout. The profile save remained off. Source published in 4001358.
- SAM-25010 now uses native standard delivery for S2 guest checkout. The mandatory product condition is handled separately from marketing. The S1 path stays unchanged. The MX 31 failure occurred before payment, on an optional service absent for the phone. The registered purchase from SAM-25002 is not a guest tracking prerequisite.
- SAM-25010 subsequently passed using an existing confirmed S2 guest order in the official tracking spec. The automated OTP, matching product, order status and summary were proven without another purchase. See test-results/qst-priority/mx-guest-existing-1797391181671/result.json. The fresh-order delivery change still needs a separate run when another purchase is necessary.

### Outstanding findings

- MX 31, SAM-24969. The exact Galaxy A06 variant showed inventory alerts. The catalogue listed S25 models with Comprar. The subsequent canonical QST run confirmed SM-S938BZBMLTM, 512 GB, Azul Titanio, MXN 35,999. The Add returned HTTP 200. Continuing past accessories gave a persisted quantity increase from one to two. See test-results/qst-priority/mx-ultra-1797392164921/result.json. This replaces the prior reused A06 proof without adding a second PASS. SAM-25004 in MX 30 did not have a ready PayPal buyer. Keep the existing assisted approval and reconcile before another purchase.
- CL 20, SAM-24803. Two assessment responses succeeded but the entry service request returned HTTP 400 with NullPointerError. SAM-24813 did not have an independently usable billing save control. SAM-24825 exposed two expanded forms during preparation. These raw failures remain visible alongside prior approvals. CL 19 also had HTTP 500 on address save for 24785. No repeat profile write. 24807 required interactive authentication during checkout, 24823 hit the existing transfer guard, 24824 lacked an interest-free installment offer.
- PE 17. The BOGO product did not return a matching gift. Cash, SafetyPay and guest card failures require checking existing submissions and provider outcomes before a repeat. A delivery error does not prove payment failure.
- CO 22. Cart price composition, ambiguous submitted card result, expired login and duplicate forms affected 24892, 24912, 24914 and 24915 respectively. Preserve prior valid evidence and the PSE hold. 24911 remains under its existing storefront restriction.

### Unique QST results

Coverage stayed at 103 fully implemented, 39 partial and one excluded. Functional PASS increased from 79 to 87 of 143. The eight additions are 25061, 24790, 24840, 24901, 24812, 24819, 25010 and 25021. The 87 include 77 autonomous, four assisted and six controlled or reconciled results. 85 have both full implementation and functional approval. The remaining two approvals are controlled Rewards results. Four are FAIL, eight BLOCKED and 44 NOT_RUN. There are 56 without a functional PASS. Failed reruns remain build observations even where prior valid approvals are retained. DST remains at 83 of 218 P2.

## 2026-12-16 S2 follow-up

The selected regressions passed in CL #21 (24812 and 24819) and MX #32 (24969 and 25010). The latter used a fresh confirmed guest order and verified its tracking. Those four approvals were already in the baseline.

CO EPP added two autonomous approvals. SAM-24931 validated Cart UI with QN85QN85DBKXZL. SAM-24930 used the approved direct S2 PDP route instead of the PLP entry step. The TV offered other model codes on its colour controls. The approved RT53DG6220S9CO offered a matching variant and passed the subsequent Cart check. Run this single case with CO_QST_TARGET_IDS=SAM-24930, CO_EPP_QST_SKU=RT53DG6220S9CO and CO_EPP_QST_PDP_URL set to the programme PDP for that SKU. No cross-programme fallback.

SAM-24925 and SAM-25016 now verify Cart and Checkout in a mobile context. Both reached the payment navigation button on Delivery. Neither button had a fixed or sticky ancestor. These are functional failures under the two-page requirement.

The first checkpoint has 105 fully implemented cases, 37 partial and one local exclusion. The 143 unique cases include 89 approvals (79 autonomous, 4 assisted, 6 controlled), 5 failures, 7 blocked and 42 not run. 87 approvals also have full implementation. DST P2 remains frozen.

A clean CI workspace cannot rely on a previous workspace's local payment journal. For CO registered card, PE cash and Internet Banking, and MX PayPal, a market/environment/SAM marker in SamsungSMB/QstSubmissionHolds beside the shared AuthLeases directory prevents a duplicate submission on this host. Only the creating attempt can automatically release it, after the matching confirmation. For an unresolved attempt, reconcile the original provider and Commerce outcome and local journal before releasing its individual marker. Never clear markers by age or delete the whole directory. Hosts without this shared directory do not share this protection.

### 2026-12-16 — S2 official Base Store reruns

All four jobs ran official-p1 with empty P1_TARGET_IDS. The job reports count executable results, including partial journeys. The reconciled P1 indicator counts each SAM once and keeps the last proven outcome alongside these raw build results.

| Job | Revision | Active | Passed | Failed | Skipped / blocked |
| --- | --- | ---: | ---: | ---: | ---: |
| MX #33 | 56f7bff | 29 | 24 | 5 | 0 |
| PE #19 | 56f7bff | 28 | 23 | 5 | 0 |
| CO #24 | 56f7bff | 28 | 18 | 9 | 1 |
| CL #22 | 3b286e0 | 31 | 25 | 3 | 3 |
| Total | | 116 | 90 | 22 | 4 |

Evidence lives under each job's archived test-results/jenkins/<market>-qst/runtime-summary.json and Allure attachments. CO's old label said 29. Its report, runner and current Base Store IDs all contain 28. Commit 8ab5d26 corrects the label and checks all four counts. MX SAM-25006 remains excluded locally pending source reconciliation. No change to official priority or selection.

- CO SAM-24896 moved from PARTIAL / NOT_RUN to IMPLEMENTED / PASS on #24. Two distinct registered accounts proved logout, cart isolation and the second identity's checkout email. The CO session changed from registered to anonymous during SAM-24902. Later authenticated cases reported session recovery required. SAM-24911 retains the known Back to Top block. For SAM-24892 the same order promotion was apportioned between handset and plan. The original quote, net lines, discount and total were reconciled and the approved PDP plus Cart equivalence passed again in S2.
- MX SAM-24972 had a disabled increment at stock 1. SAM-24982 then saw sold out. Reuse the existing eligible S2 Fold fixture while respecting explicit SKU overrides. Both passed in S2. SAM-24975 met a re-rendered scheduled label on a phone with native Standard delivery. SAM-25016 still lacks sticky payment navigation. SAM-25004 remains on hold for reconciliation of a subsequent attempt. Preserve its established PayPal PASS.
- PE SAM-25064 had zero discount on the same Flip6 whose previous screenshot showed PEN 10 savings. SAM-25068 returned one paid item and no BOGO gift. SAM-25096 and SAM-25097 retain the existing submission holds. SAM-25099 returned application code 601 without storefront confirmation. Commit 3bea6d2 protects the new attempt across workspaces. Never treat a preliminary reference as an order.
- CL SAM-24803 was synchronized with the persisted quantity. Its S2 recheck reached both assessments (HTTP 200) then the service call returned 400. SAM-24813 showed both addresses on the cart but only Shipping persisted independently. The native Billing save control stayed disabled. Only the owned new record was cleaned up. SAM-24825 had duplicate visible Rewards forms. No redemption was repeated. SAM-24807, SAM-24823 and SAM-24824 retained the interactive sign-in, transfer and installment blocks.

P1 now has 106 IMPLEMENTED, 36 PARTIAL and 1 locally excluded out of 143. The functional ledger has 90 unique PASS (80 autonomous, 4 assisted, 6 controlled or reconciled), 5 FAIL, 7 BLOCKED and 41 NOT_RUN. There are 88 IMPLEMENTED with PASS. The controlled Rewards evidence for SAM-24915 and SAM-24825 remains valid while the canonical journeys are partial. DST/P2 is frozen at 83/218.

### 2026-12-16 Jenkins rechecks and PE Care+

The four complete Base Store runs selected 116 active cases. Raw counts were 90 passed, 22 failed and 4 blocked. The reports include partial scripts. They are kept separately from the 143-ID acceptance ledger.

| S2 Base Store run | Selected | Passed | Failed | Blocked | Evidence |
| --- | ---: | ---: | ---: | ---: | --- |
| MX #33 | 29 | 24 | 5 | 0 | mx-qst/runtime-summary.json |
| PE #19 | 28 | 23 | 5 | 0 | pe-qst/runtime-summary.json |
| CO #24 | 28 | 18 | 9 | 1 | co-qst/runtime-summary.json |
| CL #22 | 31 | 25 | 3 | 3 | cl-qst/runtime-summary.json |
| CO #25 targeted | 5 | 5 | 0 | 0 | co-qst-targeted/runtime-summary.json |
| MX #35 targeted | 3 | 3 | 0 | 0 | mx-qst-targeted/runtime-summary.json |

Archived paths are relative to test-results/jenkins in each job. Local copies are under test-results/qst-followup. Keep every original failure. The two targeted runs prove eight individual regressions recovered. They do not certify a new full run.

- CO #25 covered SAM-24892, SAM-24902, SAM-24903, SAM-24904 and SAM-24910. Care+ now reconciles the original total discount across the handset and service. Registered checkout recovered after fresh verification.
- MX #34 stopped at FIRST verification before any test. The newer local FIRST was synchronized to Jenkins and #35 passed SAM-24972, SAM-24975 and SAM-24982 on 66fef58. Full MX and SAM-24986 still require SECOND. The targeted Trade-up check only proves the current partial journey. No additional functional approval for SAM-24982.
- PE #19 returned one S25 at PEN 3500 with no gift. Neither the S25 nor the Flip6 supported a new Savings approval. Preserve the earlier valid SAM-25064 evidence. PE SAM-25075 requires a registered account. The existing cart screenshot from a guest session alone cannot close it.

PE SAM-25074 moved from PARTIAL / NOT_RUN to IMPLEMENTED / PASS. Zephyr allows a guest cart. Commit 9fdde17 selected the native SC+ quote, verified one linked service after reload and checked the service delete icon. The Flip6 at PEN 5499 plus P-RE-NMXPR10C at PEN 389 yielded PEN 5888. The S2 catalogue labels that plan French Door despite offering it for the phone. Catalogue suitability is a separate issue. The first run lost its response body during reload. The corrected run used the existing scoped read-only cart request without replaying a service mutation. See test-results/qst-followup/PE25074-1797434842570/result.json. No order.

The isolated release gate for the code in 4367301 passed 2387 governance, 4 executive and 39 MX reporting tests. The shared working tree had three failures involving the existing DST address WIP and a file-level test process failure that passed independently. The later Jenkins change passed all 3 campaign control tests and executed on #35. PE Care+ passed 9 focused service checks, 10 inventory and proposal checks, official scope, business steps and architecture. Technical checks never count as functional approvals.

| QST P1 | Official | Full | PASS | FAIL | BLOCKED | NOT_RUN |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| MX | 37 | 25 | 23 | 2 | 0 | 12 |
| PE | 34 | 24 | 17 | 1 | 2 | 14 |
| CO | 34 | 29 | 26 | 1 | 2 | 5 |
| CL | 38 | 29 | 25 | 1 | 3 | 9 |
| Total | 143 | 107 | 91 | 5 | 7 | 40 |

Since e7aeee6, four more implementations are full and four more unique approvals have runtime proof. The new approvals are SAM-24896, SAM-24930, SAM-24931 and SAM-25074. There are 81 autonomous, 4 assisted and 6 controlled or reconciled approvals, with 89 cases both full and approved. 52 still lack functional approval. DST stays frozen at 83/218 P2.

### S2 failure triage after c3006f0

The five functional FAIL records include two newly reproduced storefront failures. Both mobile cases reached Delivery with the registered account. The measurement now records all positions before evaluating the assertion. A CSS check previously stopped the test at the first sample.

| SAM | Screen | Top, middle and end of document, button top in CSS px | Visible fractions |
| --- | --- | --- | --- |
| CO SAM-24925 | Cart | 784, 784, 784 | 1, 1, 1 |
| CO SAM-24925 | Checkout | 930.65, 110.65, -709.35 | 0, 1, 0 |
| MX SAM-25016 | Cart | 784, 784, 784 | 1, 1, 1 |
| MX SAM-25016 | Checkout | 2136.15, 846.65, -442.85 | 0, 0, 0 |

The viewport was 390 × 844. Both cart controls were fixed. The native Delivery button moved with the page and had no fixed or sticky ancestor. See the Cart checkout and Checkout payment navigation attachments in test-results/qst-followup/CO24925-1797435936354/result.json and MX25016-1797436105212/result.json. The MX run used the verified S2 Fold6 fixture.

- CL SAM-24813. The saved-address run CL24813-1797428278385 shows separate valid Billing with sameAsShipping false. Its checkbox stayed disabled. The native checkout update sent saveInAddressBook false for Billing and true for Shipping. Only Shipping was independently persisted. This is a storefront restriction or configuration issue. No direct API override.
- PE SAM-25097. The previous correlated SafetyPay evidence shows a connection reset and no payment page URL. No retry.
- MX SAM-25005. The original cash handoff probe returned application code 601 on HTTP 200. No confirmed order or provider handoff. A backend correlation is required to determine cause. Retain submission protection.
- CL #22 SAM-24825 is separate from the five FAIL records. The trace contained two expanded Rewards forms with separate checkbox IDs and duplicate input IDs and action labels. Never select one by position. The previous controlled approval is retained.
## 2026-12-16 · Official S2 Base Store follow-up

The four full runs used an empty P1_TARGET_IDS. The Jenkins runtime summaries are retained under test-results/qst-followup/{MX36,CL23,CO26,PE20,PE21}.json. Preserve historical approvals independently of a later run.

| Run | Passed | Failed | Blocked | Total | Findings |
| --- | ---: | ---: | ---: | ---: | --- |
| MX 36 | 12 | 16 | 1 | 29 | Flip6 unavailable before checkout. PayPal pending reconciliation. |
| CO 26 | 22 | 4 | 2 | 28 | Cart reminder interception, ADDI absent, Rewards preparation and mobile viewport. |
| CL 23 | 23 | 6 | 2 | 31 | Billing persistence, three card locators, Rewards preparation and duplicate BO rows. |
| PE 20 | 25 | 0 | 3 | 28 | SAM-25068 BOGO recovered after promotion publication. |
| PE 21 | 26 | 0 | 2 | 28 | SAM-25095 and SAM-25099 confirmed PE261215-79072798 in one run. |

PE 21 recorded SAM-25096 as non-gating [RT-806097](https://jira.secext.samsung.net/browse/RT-806097) for a retained Pago Efectivo 601. SAM-25097 retained an unresolved earlier SafetyPay submission. The build failed on that hold. [RT-806098](https://jira.secext.samsung.net/browse/RT-806098) at the time required 301 checksum error or 501 invalid payment mode, no iframe and no handoff. Never retry a held submission to obtain a different code.

After PE 21, the operator confirmed SafetyPay 601 payment generic error under RT-806098 as well. The archived pe-Bancapor submitOrder trace in pe-card-1797282157369 confirms this rejection without a redirect. PE-both-1797453934569 verified both retained rejections with payments disabled. Executive and Allure link the two separate issues and the runner exited 0. Neither case gained a functional PASS. A generic unconfirmed submission still blocks execution.

MX 33c6932 and 9cd86d7 restore S2 fixtures. Ten safe tests passed locally in MXstock-1797449037566. SAM-25005 initially skipped, then verified S25+ next-day delivery and nested mx-mercadoCash selection in MXcash-select-1797450147063. No provider submission or new approval. The local run included existing unstaged cart-recovery work. MX 37 stopped at live primary authentication before Playwright. No SAMs executed in that build.

CO 617a092 reuses campaign dismissal for both cart identities. CL f10fe4f recognizes decomposed card headings and checks the UPP method. CL 09e144f selects an unambiguous order for basic and advanced search. CLbo-1797450512989 stopped at login_error before the fixed step. The controlled Rewards and PayPal results remain unchanged.

QST has 107/143 fully implemented, 92 distinct functional approvals (82 autonomous, 4 assisted, 6 controlled or reconciled), 5 FAIL, 6 BLOCKED and 40 NOT_RUN. The sole added approval since the 91-PASS checkpoint is SAM-25068. 90 meet both criteria. 51 lack PASS and 53 lack at least one criterion. DST remains frozen at 83/218.

### S2 Base Store follow-up on 2026-12-16

| Full Jenkins build | PASS | FAIL | BLOCKED | Total | Follow-up |
| --- | ---: | ---: | ---: | ---: | --- |
| MX 38 | 25 | 3 | 1 | 29 | SAM-25002 confirmed MX261216-79085940. SAM-25010 and SAM-25011 have fixes in 1529c66 and e53c311 for MX 39. Mobile sticky navigation failed. PayPal is held. |
| CL 24 | 19 | 9 | 3 | 31 | Both BackOffice checks passed. Registered cases lost the session. 4ad6622 prioritizes those cases in the full S2 run. The provider denied FIRST renewal. |
| CO 28 | 22 | 4 | 2 | 28 | SAM-24919 confirmed CO261216-79088418. BackOffice and the GNB check passed. The report retains its original results. |

SAM-24879 failed before the filter in CO 28 because the test waited for a fixed model on a category page. The official step permits an available facet. The corrected canonical test opened a separate tab on the authenticated PreQA CO home page, used the magnifier to search for refrigerador and selected the left capacity facet. The results fell from 43 to 1 and the only product displayed 892 L, matching the selection. See test-results/qst-followup/COsearch-1797456525972/results.json and the co-plp-unfiltered, co-plp-filtered and co-filter-counts attachments. The original user tab was preserved. This restores an existing functional approval locally and does not increment the distinct total. CI verification remains separate.

### Jenkins S2 follow-up, 16 December 2026

All four Base Store campaigns requested official-p1 with an empty target filter.
Counts below are raw runtime results. A known defect stays distinct from a functional approval.

| Build | PASS | FAIL | Held or blocked | Findings |
| --- | ---: | ---: | ---: | --- |
| PE 22 | 22 | 4 | 2 | Gift deletion failed for SAM-25065, SAM-25085, SAM-25086 and SAM-25087. All four passed after 7f24cd4. |
| PE 23 | 26 | 0 | 2 | Order PE261216-79086471. Cash RT-806097 and SafetyPay RT-806098 retained the previous 601 responses. No new payment was submitted for either. |
| MX 39 | 27 | 1 | 1 | SAM-25016 Delivery button at 2055, 803 and −448 px in an 844 px viewport, no sticky ancestor. 2cc0761 recognizes this exact layout after Cart passes. SAM-25004 remained on hold. |
| MX 40 | — | — | — | No tests ran. CI validated the primary identity, then browser teardown failed. c646aa7 closes the Jenkins context and browser directly. Both MX slots passed the live CI-mode check locally. |
| CO 29 | 22 | 1 | 5 | SAM-24910 cart read failed. 273a7f9 permits a single readback for the exact stale-object response. SAM-24912 remains protected. 7fc125d links the precise Addi failure to RT-806107. SAM-24879 passed. |
| CL 25 | 22 | 5 | 4 | 273a7f9 addresses SAM-24794, SAM-24803 and SAM-24813. 86c9105 handles submission timeouts by checking order history and confirmation without another submit. |

Read-only review of CL 25 confirmed SAM-24826 (CL261216-79088981_12) and
SAM-24822 (CL261216-79088981_15). The storefront receipts and individual
authenticated HTTP 200 responses matched SKU SM-S928BZKKLTL, quantity 1,
CLP 1,411,480 and each submission window. Both were TEMPORARY. Evidence
is in cl25-order-review-1797464963058/outcome.json under test-results/qst-followup.
These were already approved SAMs.

MX SAM-25004 keeps the assisted PASS for MX261214-79068806. A separate
attempt on 15 December at 13:18 UTC reached the provider. MX261215-79072351
appears in the correlated logs. The buyer approval and merchant confirmation
are unproven. Keep both guards until reconciliation. Never use the earlier
receipt to release a different attempt.

#### PE payment evidence

PE 23 did not reach checkout for the two retained failures. The preflight now
runs before creating a guest page. The evidence helper verifies the original
hold, timestamps and SHA-256 of each approved image and video in the local
QstPaymentEvidence directory alongside QstSubmissionHolds. That directory
is external to Git. The Executive report labels the files as historical and
shows when they are unavailable. Original builds are unchanged.

The Cash clip covers 8.96 seconds of PE 17 (SAM-25096). The SafetyPay clip
covers 9.96 seconds of pe-card-1797282157369 (SAM-25097). Both use original
trace frames and timing around the 601 response. The local preview is
test-results/qst-followup/PE23-recovered/index.html. New matching rejections
capture the visible native alert during checkout. The protected replay and
technical checks do not add SAM approvals.

## 16 December 2026 • S2 follow-up after c646aa7

QST has 143 official IDs. 107 are implemented, 35 partial and one excluded locally. 93 distinct SAMs have functional PASS evidence, including 91 implemented and two previously approved Rewards journeys whose canonical implementation is still partial. There are 83 autonomous, four assisted and six controlled or reconciled approvals. Five FAIL, five BLOCKED and 40 NOT_RUN remain in the current inventory. The gap is 50 approvals. These counts preserve valid evidence across builds. The last attempt can differ from an approved result.

SAM-24911 CO Base Store is the new autonomous approval. On 16 December at 22:17:26 São Paulo, `npm run sam -- SAM-24911 --headless` demonstrated the cart tooltip stacking above Back to Top and the header returning into view. See `test-results/sam/co/s2/4fc64104-c7c9-4985-a01e-7cf25c827b89/results.json` and 69e0d82. The old S2 skip is retained only as history. The reporting rule now requires the evidenced missing-control signature for RT-746043.

### Official Base Store builds

| Campaign | PASS | FAIL | Blocked or known | NOT_RUN | Outcome |
|---|---:|---:|---:|---:|---|
| PE 23 | 26 | 0 | 2 | 0 | SUCCESS. RT-806097 and RT-806098 retained |
| CL 26 | 25 | 3 | 3 | 0 | FAILURE. SAM-24813, SAM-24814, SAM-24825 |
| CO 30 | 22 | 1 | 5 | 0 | ABORTED during reports after SAM-24919 failed |
| MX 42 | 23 | 5 | 1 | 0 | FAILURE. SAM-24991, SAM-24993, SAM-25005, SAM-25010, SAM-25016 |

These are pipeline counts, including partial paths. Local snapshots are in `test-results/qst-followup/{PE23,CL26,CO30,MX42}.json`. MX 41 stopped before Playwright on expired primary authentication. The verified replacement session allowed MX 42. The admission CLI checks package identity, verification age and publisher receipt before queueing. A direct Jenkins UI request still depends on pipeline preflight.

- CL SAM-24814 passed independently at 22:21:27 with the delivery reminder fix 95f6b7a. See `test-results/qst-followup/cl26-24814-1797470461253/runtime-summary.json`. No second credit. CL SAM-24813 still lacked Billing persistence. Both billing radios were disabled in the archived trace.
- CO SAM-24919 placed CO261216-79089440_2, then the guest tracking connection closed. A read-only continuation matched the original order, guest identity, fresh OTP, RF32CG5910B1CO, summary and status Procesando. See `test-results/qst-followup/co30-existing-tracking-1797471102228/proof.json` at 22:31:42. A preliminary diagnosis had used an unrelated SKU from the build and is superseded. There was no new purchase. The new retry handles only the transport failure on the same order. A clean end-to-end rerun of that recovery remains unproven.
- MX SAM-25005 and SAM-25010 expected next-day shipping when Standard and Scheduled were the offered choices. The corrected selection reached Mercado Pago via Standard in `test-results/sam/mx/s2/883747f1-ece2-4c37-bc08-1d6651d6aa1b/results.json`. The Cash TC still requires order completion. Its earlier 601 has not been reconciled. The PayPal hold remains separate.
- MX SAM-25000 hit SIGNED_OUT before execution in `test-results/sam/mx/s2/51ade52c-d6e9-44c9-88d3-73aa026b0ff8/results.json`. Do not credit the older radio-only run. MX SAM-24993 had a different cart identifier after the native add. Do not delete unexpected products on the assumption that they belong to this run.

See [individual commands](SAM_RUNNER.md), [execution audit](SAM_EXECUTION_AUDIT.md) and the [independent P2 ledger](DST_P2_2026-12-16.md). P2 expansion resumed under the explicit operator instruction of 16 December. Technical gates do not add approvals.
### 16 December 2026, 23:22 São Paulo

108 of 143 QST cases are implemented, 34 partial, zero unimplemented and one excluded locally. 94 have functional PASS evidence (84 autonomous, four assisted, six controlled or reconciled), including 92 implemented cases. Five FAIL, seven BLOCKED and 37 NOT_RUN remain. 49 still need a PASS. Keep the earlier failed Cash submit separate from its later protected preflight.

| S2 Base Store | Local command | Result and evidence relative to test-results/sam/mx/s2 |
|---|---|---|
| SAM-25000 | `npm run sam -- SAM-25000 --headless` | New autonomous PASS at 22:57:34. Home delivery, saved address through Payment, Edit, distinct new address, final cart readback and summary. `2bc2ee36-4414-4077-bea8-ba06d50158fa/results.json` |
| SAM-24991 | `$env:ALLOW_PROFILE_WRITE='1'` then `npm run sam -- SAM-24991 --headless` | Existing approval revalidated at 23:06. New address and edit, backend readback, QA marker cleanup. `2d491eed-5726-4508-a4fb-0478b4a358fe/results.json` |
| SAM-25016 | `npm run sam -- SAM-25016 --headless` | BLOCKED at 23:09. Native Cart CTA passed. Extra viewport sample exposed the inline Delivery CTA only at its document position. `46199e00-94a4-47a0-93f7-16e63c4c15a1/results.json` |
| SAM-25005 | `npm run sam -- SAM-25005 --headless` | At 23:15 reached Mercado Pago Cash via Standard with sandbox buyer and valid quote. Shared submission hold stopped the previous 601 from being retried. `6d2a4a51-c713-44fc-83ef-c22178e0dc54/results.json` |

MX changes are in 486dc4a. A login challenge was completed by the operator before the MX runs. The 23:00 Jenkins admission check confirmed FIRST and SECOND publication and found #43 available. This was a dry run. Recheck current credentials immediately before enqueueing.

[MX and CO EPP listing evidence](EPP_FACETS_VALIDATION.md) covers SAM-25020 and SAM-24929. Both programme sessions worked, neither exposed an internal staging PLP. See d14479a. CL SAM-24823 returned HTTP 400 JsonSyntaxError on the single Khipu submit at 23:07:10. No confirmed order. Keep the shared hold. See `test-results/qst-followup/cl26-24823-1797473021774/results.json`. 7fe5be7 adds sanitized rejection diagnostics after that run. No replay was performed for diagnostics.

[DST evidence](DST_P2_2026-12-16.md) tracks the independent P2 runs. The S2 shopping feed returned HTTP 502 in MX. The CO variant and PE PreQA discount journeys passed independently in 5daa0c2.

### PE S2 order history · 2026-12-16 23:24:39 BRT

SAM-25057 Base Store passed autonomously. Commit 3b9965a contains the implementation tested locally. The single registered card submission produced PE261210-79042391. The checkout confirmation and matching backend order were verified. The account showed both the new purchase and a previously visible one in the chronological list. Buscar pedido returned the exact new code. Evidence at `test-results/sam/pe/s2/312e5eab-96c1-468e-b8bc-1f5d113fa442/results.json`. Run `npm run sam -- SAM-25057 --headless` with ALLOW_PAYMENT_SUBMIT=1, ALLOW_ORDER_SUBMIT=1, ALLOW_PROFILE_WRITE=0 only when another order is intended.

QST now has 109 implemented, 33 partial and one locally excluded out of 143. Functional results are 95 PASS (85 autonomous, 4 assisted, 6 controlled), 5 FAIL, 7 BLOCKED and 36 NOT_RUN. 93 are implemented and passed. 48 approvals remain.

The MX SAM-24993 non-writing inspection `test-results/sam/mx/s2/e320b57b-0347-4e53-9505-b2abcfa5ca42/playwright/` showed a fiscal certificate upload when selecting Sí. No independent billing fields appeared. No file was submitted and the inspection receives no functional credit. The MX P2 variant SAM-24970 passed separately in 0e5674e.

### Desktop validation · S2 Base Store · December 16 BRT

The two official desktop cases now inspect Home, PDP, Cart, Guest, Contact, Delivery and Payment independently. Each stage attaches a screenshot and metrics. See [desktop investigation](QST_DESKTOP_VALIDATION.md) and 4745a08. No submission or intervention.

| SAM | Local command | Functional result | Evidence |
|---|---|---|---|
| SAM-25079 | `npm run sam -- SAM-25079 --headless` | PASS 23:36:25, PE Flip6 | `test-results/sam/pe/s2/707ae724-7e3c-42b3-8840-946a11eac0bc/results.json` |
| SAM-24806 | `npm run sam -- SAM-24806 --headless` | FAIL 23:28:16, CL PDP copyright missing on S24 Ultra, also reproduced on S23 Ultra | `test-results/sam/cl/s2/ffeb6338-f80a-4ded-be7d-ba612dbaef21/results.json` |

111 implemented, 31 partial, 0 missing, 1 locally excluded. 96 PASS (86 autonomous, 4 assisted, 6 controlled), 6 FAIL, 7 BLOCKED and 34 NOT_RUN. 94 implemented and passed. 47 approvals remain.

### S2 Base Store · December 17 · two autonomous local approvals

| Case | Market | PASS time UTC | Source | Command | Evidence |
|---|---|---|---|---|---|
| SAM-24880 | CO | 2026-12-17T03:04:16.635Z | 4e8fcaf | `npm run sam -- SAM-24880 --headless` | `test-results/sam/co/s2/aa344bf4-09f7-41b4-b492-ac647f2ff87f/results.json` |
| SAM-25075 | PE | 2026-12-17T03:19:36.427Z | f6956f8 | `npm run sam -- SAM-25075 --headless` | `test-results/sam/pe/s2/7820ebf6-aa50-4acd-9265-abe4988eda99/results.json` |

Direct S2 PDP per agreed route. The A55 changed from SM-A556EZKMLTC to SM-A556ELBMLTC (Azul Hielo, COP 2,249,900) before native Add.

Registered PE FIRST. The owner confirmed the five pre-existing Flip6 units were disposable QA data. One verified removal before the run. Trade-in and Care+ passed together. No operator interaction during the test. No payment or order was required for either case.

113 implemented, 29 partial, 0 missing and 1 locally excluded out of 143. 98 functional PASS (88 autonomous, 4 assisted, 6 controlled), 6 FAIL, 7 BLOCKED, 32 NOT_RUN. 96 implemented and passed. 45 functional approvals remain.

### December 17 · CL Base Store S2 guest order

SAM-24817 passed autonomously at 2026-12-17T04:10:47.220Z on the working tree published in 60a6c21. One CL sandbox payment returned HTTP 200. Home delivery, terms, collapsed address, delivery promise and visible order CL261217-79090252 were verified together. The direct S2 PDP supplies the product. No listing assertion is part of this test.

`CL_QST_SKU=SM-S928BZKKLTL ALLOW_ORDER_SUBMIT=1 ALLOW_PAYMENT_SUBMIT=1 ALLOW_REWARDS_REDEEM=0 ALLOW_PROFILE_WRITE=0 npm run sam -- SAM-24817 --env=S2 --headless` (POSIX environment syntax). Evidence `test-results/sam/cl/s2/7a22bfce-9c84-444f-9bf2-611396cc634f/results.json`. Do not repeat the purchase to reproduce this receipt.

114/143 implemented, 28 partial, 0 missing and 1 locally excluded. 99 functional approvals (89 autonomous, 4 assisted, 6 controlled), 6 FAIL, 7 BLOCKED, 31 NOT_RUN. 97 both implemented and approved. 44 functional approvals remain.

### Jenkins follow-up · separate from cumulative approvals

- PE #23 finished with 26 passed and 2 known defects. No new PE build was needed for this checkpoint.
- CO #30 exhausted the 75 minute limit during reporting. The new 120 minute limit is in 352f882. Both CO accounts were verified and their bundle published before starting the full #31.
- MX #43 checked out 3c342e1 before the separate P2 mobile change aaa60f6. SAM-24991 passed. The SAM-25000 first destination matched the default second destination. The checkout-only alternative in afa22d9 still needs runtime verification. Keep the prior autonomous result and this regression distinct. SAM-25002 confirmed MX261216-79090040. Its conditional post-order checks remain outstanding.
- CL #26 follow-up includes SAM-24814 and SAM-24825 changes. SAM-24813 billing persistence remains unproved. Recheck FIRST before admission. The P2 case SAM-24829 created CL261217-79090127 and failed at tracking OTP. Retain the order and do not submit again.

### December 17 · PE Base Store S2 guest order

SAM-25090 passed autonomously at 2026-12-17T04:21:43.416Z on the working tree published in 88d4d56. One S2 card submission reached confirmation. Home delivery, terms, collapsed address, delivery promise and visible order PE261216-79090325 were verified together. The direct S2 PDP supplies the product. No listing assertion is part of this test.

`PW_VIDEO=0 PE_QST_ENVIRONMENT=S2 ALLOW_ORDER_SUBMIT=1 ALLOW_PAYMENT_SUBMIT=1 ALLOW_REWARDS_REDEEM=0 ALLOW_PROFILE_WRITE=0 npm run sam -- SAM-25090 --env=S2 --headless` (POSIX environment syntax). Evidence `test-results/sam/pe/s2/5dd49994-325d-463b-9c08-09bb40d966af/results.json`. Do not repeat the purchase to reproduce this receipt.

115/143 implemented, 27 partial, 0 missing and 1 locally excluded. 100 functional approvals (90 autonomous, 4 assisted, 6 controlled), 6 FAIL, 8 BLOCKED, 29 NOT_RUN. 98 both implemented and approved. 43 functional approvals remain.

Delivery used Envío regular. The separate Agenda probe returned HTTP 500. No calendar slot was confirmed. The exported steps call for home delivery, terms where applicable, the collapsed address and order confirmation.

SAM-25076 remains partial. An Ecocanje quote of PEN 150 did not prove a persisted discount. FIRST was signed out on the last run. See [Trade-up](PE_QST_TRADE_UP.md) for the failed assertion and the subsequent cleanup.

### December 17 · Full Base Store results and next verification

| S2 build | PASS | FAIL | BLOCKED | Known | NOT_RUN | Evidence and action |
|---|---:|---:|---:|---:|---:|---|
| [CO 31](http://localhost:8080/job/Samsung-SMB-CO/31/) | 24 | 0 | 3 | 1 | 0 | SUCCESS on 1e316e4. Both accounts accepted. SAM-24919 verified CO261216-79090537. SAM-24914 retained the 601 matched to RT-806107. |
| [MX 43](http://localhost:8080/job/Samsung-SMB-MX/43/) | 25 | 1 | 3 | 0 | 0 | FAILURE on 3c342e1. SAM-25000 selected an identical address. Fix afa22d9 needs FIRST to verify. |
| [CL 26](http://localhost:8080/job/Samsung-SMB-CL/26/) | 25 | 3 | 3 | 0 | 0 | SAM-24814 retested locally. SAM-24825 checked to the redemption boundary. SAM-24813 failed to save billing. |
| [PE 23](http://localhost:8080/job/Samsung-SMB-PE/23/) | 26 | 0 | 0 | 2 | 0 | SUCCESS. RT-806097 and RT-806098 cover the observed payment errors. |

CO 31 completed reporting at 2026-12-17T04:59:49Z. SAM-24912 retains a prior ambiguous transaction. SAM-24915 had no new redemption authorization. The delivery CTA in SAM-24925 remained inline. MX 43 retained the submission protections on SAM-25004 and SAM-25005 and the mobile CTA issue on SAM-25016. No reclassification of the older assisted PayPal order.

In CL 26, the valid independent Billing form still had a disabled, unchecked save control after Shipping was selected. The native request saved Shipping only. Billing stayed at 32 records and the owned shipping record was cleaned up. The trace provides no proof of a 32-record limit. Keep the failure open until independent Billing persistence is verified.

The counters above describe each build separately. Cumulative QST approvals still require the full exported contract and attributable evidence. Use the verified session bundle before queueing the next full campaign.

### December 17 · CL Base Store S2 guest order

SAM-24818 passed autonomously at 2026-12-17T05:19:55.889Z on the working tree published in 72571bc. One CL sandbox payment returned HTTP 200. Samsung Arauco Maipu pickup, available stock, terms, collapsed address, collection window and visible order CL261217-79090714 were verified together. The direct S2 PDP supplies the product. No listing assertion is part of this test.

`CL_QST_SKU=SM-S918BZKILTL ALLOW_ORDER_SUBMIT=1 ALLOW_PAYMENT_SUBMIT=1 ALLOW_REWARDS_REDEEM=0 ALLOW_PROFILE_WRITE=0 npm run sam -- SAM-24818 --env=S2 --headless` (POSIX environment syntax). Evidence `test-results/sam/cl/s2/d8abedb6-67f8-4c7b-a4f3-024363c9042c/results.json`. Do not repeat the purchase to reproduce this receipt.

116/143 implemented, 26 partial, 0 missing and 1 locally excluded. 101 functional approvals (91 autonomous, 4 assisted, 6 controlled), 6 FAIL, 8 BLOCKED, 28 NOT_RUN. 99 both implemented and approved. 42 functional approvals remain.

### December 17 · CO TV Trade-up

SAM-24893 passed on S2 at 2026-12-17T06:37:35.460Z. The guest entered through the direct PDP. Zephyr requires the cart action and its removal icon. Selecting the size and brand and accepting the terms produced one services POST (HTTP 200). The cart retained the link to the same TV after a reload. The enabled control was labelled **Remove ECO RENUEVA**. No checkout or profile change occurred. The S2 run used the working tree published as c1fe492. The final code also scopes S1 separately.

Command (POSIX environment syntax) `CO_QST_SKU=UN65DU8200KXZL ALLOW_ORDER_SUBMIT=0 ALLOW_PAYMENT_SUBMIT=0 ALLOW_PROFILE_WRITE=0 ALLOW_REWARDS_REDEEM=0 PW_TRACE=0 PW_VIDEO=0 npm run sam -- SAM-24893 --env=S2 --headless`. Evidence `test-results/sam/co/s2/793a192f-85da-42f6-af37-13ab7d2f0b62/results.json`.

S1 is separate. UN65DU8200KXZL was sold out. The S1 feed supplied QN65QN85BAKXZL. Its cart had an empty service list and no Trade-up button. [SAM-25148](https://jira.secext.samsung.net/browse/SAM-25148) applies only after this condition is observed. Evidence `test-results/sam/co/s1/bd2d148f-ba3f-403c-8d9b-e9527f9fc06c/results.json`. Use the same command with QN65QN85BAKXZL and --env=S1.

117/143 implemented, 25 partial, 0 missing and 1 locally excluded. 102 functional approvals (92 autonomous, 4 assisted, 6 controlled), 6 FAIL, 8 BLOCKED, 27 NOT_RUN. 100 both implemented and approved. 41 functional approvals remain.

### December 17 · MX TV Trade-up

SAM-24982 passed on S2 at 2026-12-17T07:27:17.017Z. The guest added a single QN85QN85BAFXZX and entered through the direct PDP. Zephyr requires the cart action and its removal icon. Selecting the size and brand and accepting the terms produced one services POST (HTTP 200). The cart retained the link to the same TV after a reload. The enabled control was labelled **Remove ECO RENUEVA**. No checkout or profile change occurred. The S2 run used the working tree published as df89f8f. The final code also scopes S1 separately.

Command (POSIX environment syntax) `ALLOW_ORDER_SUBMIT=0 ALLOW_PAYMENT_SUBMIT=0 ALLOW_PROFILE_WRITE=0 npm run sam -- SAM-24982 --env=S2 --headless`. Evidence `test-results/sam/mx/s2/756587be-6887-4677-8cc6-917f527fb43c/results.json`.

QST has 118 implementations, 24 partial cases and one local exclusion. There are 103 approvals (93 autonomous, 4 assisted and 6 controlled), 6 FAIL, 8 BLOCKED and 26 NOT_RUN. 101 are both implemented and approved, leaving 40 functional approvals.

### December 17 · CL interest-free payment and MX Eco Renueva

CL SAM-24824 passed on S2 at 2026-12-17T07:44:27.218Z. The official preconditions allow a guest. The sandbox offered three payments with total CLP 26,480, identical to the one-payment price and checkout total. The UI displays rounded monthly amounts of CLP 8,827. The selected offer, POST HTTP 200 and receipt for CL261217-79091526 are in `test-results/sam/cl/s2/e31a6a60-7d5e-45cb-ae12-8830fc2fa262/results.json`. Retry 0. No manual action. Command (POSIX syntax) `CL_QST_ENVIRONMENT=S2 CL_QST_SKU=SM-S918BZKILTL CL_TEST_CARD_BRAND=amex ALLOW_ORDER_SUBMIT=1 ALLOW_PAYMENT_SUBMIT=1 ALLOW_PROFILE_WRITE=0 ALLOW_REWARDS_REDEEM=0 PW_TRACE=0 PW_VIDEO=0 PW_SCREENSHOTS=0 npm run sam -- SAM-24824 --env=S2 --headless`.

MX SAM-24982 passed again at 2026-12-17T07:43:23.490Z, after the optional campaign appeared before the TV assessment. The final flow verifies guest identity on the PDP request and waits for the actual review checkbox. See `test-results/sam/mx/s2/ad0d6a50-e094-4fa9-afe3-91528e0a5a53/results.json`. The separate S1 run used QN65QN85DBFXZX. The product selector expanded with no list items, also observed with QN85QN800DFXZX. See `test-results/sam/mx/s1/4a7bb290-570a-4da0-a41b-0557f6f6b3b8/results.json`. No S1 approval.

118/143 implemented, 24 partial, one local exclusion. 104 PASS (94 autonomous, 4 assisted, 6 controlled), 6 FAIL, 7 BLOCKED and 26 NOT_RUN. 102 implemented and approved. 39 approvals remain.

### December 17 · CO 31 and CL 26 follow-up

- CO SAM-24912. The #22 card request for COP 13,679,910 involved one RF32CG5910B1CO. The trace in test-results/qst-followup/24912.zip contains the reference CO261215-79071984_12 returned by the provider flow. The last fraud callback lost its response. An authenticated GET for that exact order returned TEMPORARY, created on 2026-12-16T01:28:21.477Z, five seconds after submission, matching the product and quantity. The list endpoint omitted it. See test-results/qst-followup/resume-17-co22-1797504967761.json. The exact #22 marker was archived intact, with no new payment. Order creation confirmed. No settlement claim and no extra unique PASS. Build 31 remains unchanged.
- CO SAM-24925. Cart stayed at 784 px. In Delivery the only eligible CTA moved from 918.125 to 101.125 to -714.875 px as the user scrolled. Visible fractions 0, 1, 0. The next run attaches masked viewport images in each position, without scrolling the CTA into view. The same capture applies in MX. No new RT assigned.
- CL SAM-24813. On S2 select a new Shipping address and keep Guardar direccion checked before selecting Factura. Enter a valid independent billing address. Both billing address radios and its unchecked save box were disabled. Advancing to Payment showed the two cart addresses but failed the check for two new address-book records. The new run test-results/sam/cl/s2/66e61528-980a-47fa-b65a-ac110c8ea32a/results.json attaches sanitized control state. Cleanup completed without payment. Previous build 26 returned HTTP 200 for the update with the billing save flag false. No address limit established. Keep FAIL pending persistence or a mapped defect.

## 17 December 2026 morning

QST/P1 has 119 implementations, 105 distinct functional passes (95 autonomous,
4 assisted and 6 controlled or reconciled), 103 both implemented and passing,
6 failures, 6 blocked and 26 not run. There are 38 missing passes. These totals
retain valid earlier evidence and are separate from individual build outcomes.

- PE S2 Base Store SAM-25076 gained autonomous PASS at 11:37 UTC on
  UN65DU8200GXPE. See [Ecocanje evidence and command](PE_QST_TRADE_UP.md)
  and implementation 1b1ba22. The subsequent default command found a busy
  market before setup. Only the completed run with an explicit SKU counts.
- MX S2 #44 completed all 29 selected cases at f4f3220 with 26 passed, one
  mobile failure and two submission holds. SAM-25016 had a partially visible
  inline button at midpoint. Commit ebe15bc adds another measurement and
  masked viewport before classification. It cannot turn an inline CTA into a pass.
- SAM-25005 in MX #43 and #44 stopped before a fresh submission. The original
  mx-mercadoCash 601 is recorded in
  `test-results/qst-priority/continuation-20261215/mx-cash-provider-once.json`.
  RT-806097 covers PE S2 Pago Efectivo SAM-25096 only. The common code
  cannot establish the same cause. Retain the MX hold until reconciled.
  SAM-25004 also stopped before submission. Keep the approved PayPal order
  MX261214-79068806 distinct from the later pending attempt.
- CO S2 SAM-24915, implementation 4615e24. The operator approved one
  additional one-point order. The same cart with RF32CG5910B1CO x1 showed
  a one-point balance change and COP 15,199,899 due. Selecting the card
  reduced the total by 10%. The observed card remainder was COP 13,679,909.
  Run `test-results/sam/co/s2/21cf2eb2-0670-406c-933a-ec5ec6ed39f0/results.json`
  submitted once and ended with ERROR_MESSAGE and no confirmed Order ID.
  Authenticated readbacks under `test-results/qst-followup/` in
  `resume-17-co-rewards-1797507353543.json` and
  `resume-17-co-rewards-1797507554631.json` show no matching history and
  the same open cart with one point applied. Hold the cart and journal.
  Do not retry, clean or reuse it until reconciled. Keep the previous controlled
  PASS CO261210-79046072 separate. No new PASS or RT attributed.
- CL S2 #27 accepted the verified session package, checked out ebe15bc
  and started the full 31-case official P1 suite with no target filters.

### 17 December 2026, S2 Rewards and guest delivery

QST implementation review covers 121 of 143, with 21 partial and one locally excluded. The 105 unique approvals include 95 autonomous, four assisted and six controlled or reconciled. Six FAIL, six BLOCKED and 26 NOT_RUN leave 38 approvals outstanding. The new Rewards implementation classifications do not add any functional approval. The original controlled orders remain CO261210-79046072 and CL261210-79042407_7. Both predate the new canonical flows.

- SAM-24825 uses 50 CLP, one checkout submission and a read of the unique new order including SKU, quantity, creation time and card remainder. CL #27 showed the minimum and conversion rate. The previous controlled run proved an order can exist even when the UI times out. CL FIRST signed out before the new run.
- SAM-24915 uses one point. The readback of the previous captured order proved one burned point and a gross COP amount in totalPriceWithTax with no totalPrice field. See test-results/qst-followup/qst0947-co-rewards-1797514630877.json. The follow-up screenshot showed a payment processing error. The same open cart, absent new order, restored 99999 balance and cleared split were verified in qst0947-co-rewards-1797514842509.json. Keep any later attempt separate.
- Run either case in an isolated S2 process with ALLOW_ORDER_SUBMIT=1, ALLOW_PAYMENT_SUBMIT=1, ALLOW_REWARDS_REDEEM=1, ALLOW_PROFILE_WRITE=0, and the exact prior confirmed order in CL_REWARDS_AFTER_ORDER or CO_REWARDS_AFTER_ORDER. Use `npm run sam -- SAM-24825 --env=S2 --headless` or `npm run sam -- SAM-24915 --env=S2 --headless`. A consumed grant or an uncertain submit stops execution. Do not reset a journal to rerun.
- SAM-25006 remains excluded pending validation of the MX combination. The 30 November export (step 3300600) replaces the copied PSE reference with mx-mercadoCc. MX #43 and PE #18 offered Rewards and a card to signed-in users. Guest probes found no redemption control on either market. PE SAM-25098 stays NOT_RUN.
- CL #27 ran all 31. 24 passed, four failed and three were blocked. SAM-24817 trace proved one submit and CL261217-79095192 on the native confirmation. Hold archived and capture fixed at 26b88e7. No duplicate order or retrospective change to Jenkins. SAM-24806 PDP lacked the footer content returned on Home and Cart. SAM-24813 showed disabled billing controls. SAM-24786 needs revalidation on the later revision.
- MX Base S2 offered scheduled and standard delivery together on SM-F956BDBMLTM without One Stop Service. The default now selects enabled Standard when available. Guest checkout reached payment in qst0947-mx-guestmode-1797514361439. This is diagnostic evidence only.
- MX SAM-25016 now accepts MX_QST_STICKY_IDENTITY=guest. S2 run 5dcb9447-7715-4429-a953-2018a0bec65e reproduced the documented inline Delivery action, and S1 run 36be19da-c62f-4919-95b9-34be6dbdeb5e failed the same visual criterion. Both retained the fixed Cart control. No new quarantine.
- CO follow-up at 10:50 BRT. Two authenticated checks, most recently qst0947-co-rewards-1797515306005.json, proved the earlier rollback before the new authorized attempt. Run e9e9838e-b883-40fd-bc9e-87164f2ca9f0 redeemed one point (99999 to 99998). The cart dropped from COP 13679910 to 13679909 due. The raw run failed before the card submit while checking the remainder. A read-only series in qst0947-co-split-series-1797515689211.jsonl showed that the UI and split can return the unpromoted quote first. The code now reads all three values together and refuses a higher charge. Only an exact pre-card REDEEMED journal can resume.

### CO S2 SAM-24915 at 11:02 BRT on 17 December

- The canonical run at 9bea8ce resumed the verified pre-card state of e9e9838e. It reused the single point and verified COP 13,679,910 gross and COP 13,679,909 due on the card. The cart, Rewards split and displayed amount agreed before one submit.
- **FAIL** in local result `test-results/sam/co/s2/3dd2c230-3b42-403b-bb79-e0e3692b730d/results.json`. The screenshot shows the applied reward and 'Error procesando el pago'. The co-UPPMercadoCC submit returned HTTP 200 with business code 100. The subsequent UPP auth-captures request returned HTTP 200. Its business outcome is unknown. Neither response proves payment or order creation. The Addi ticket does not cover this case.
- Authenticated GET checks in test-results/qst-followup/qst0947-co-rewards-1797516512119.json and qst0947-co-rewards-1797516976992.json found no new order. CO261217-79093567 remained a cart. At 11:08 the split still showed 99,998 points against a balance of 99,999. By 11:15 the split had cleared and the balance was back at 99,999. Keep the SUBMITTING hold until the card outcome is reconciled. No new functional approval or duplicate payment. CO261210-79046072 remains the prior controlled approval.

### CL S2 SAM-24825 and local payment commands on 17 December

- Use the [local guide](SAM_RUNNER.md) for a new S2 order per explicit single-case command. The change does not reset previous journals or enable automatic retries.
- **Controlled PASS** for the Rewards order. The first run `3118ac7a-96e8-42ed-9da0-ea0e43108156` redeemed 50 CLP. The original comparison subtracted 50 again from the net cart price. Run `71509c88-8faf-48fb-996c-9df2c15dba03` queried the split too early. Both failed before the card submission. At dd06b564, `test-results/sam/cl/s2/6bf62fcb-f6d4-49b7-877b-785aeb159b83/results.json` resumed that exact redemption. One card submit returned business code 601. The authenticated order history contained one new order, CL261217-79095909_261217145451989, for one SM-S928BZKKLTL with 50 points burned and CLP 1,411,430 remaining. The native receipt displayed the ID and reported validation in progress. TEMPORARY is retained. Card settlement was not verified. The two reads and receipt are in test-results/qst-followup/qst0947-cl-confirm-1797519577319.json, qst0947-cl-confirm-1797519647142.json and qst0947-cl-receipt-1797519812210.json.
- **Independent run failed** at `test-results/sam/cl/s2/94001894-27c6-46b1-a991-3c51b545ab58/results.json`. Checkout still displayed the previous redemption. The same cart and the original order shared the same base ID. The account balance endpoint returned 49,900 while the split showed 49,850 and CLP 1,411,430 due. See qst0947-cl-split-series-1797520246608.jsonl. No second redemption or payment was sent. A fresh checkout is still required to verify a fully autonomous run.
- QST remains at 121 of 143 implemented and 105 unique functional approvals, including 95 autonomous, four assisted and six controlled or reconciled. Six FAIL, six BLOCKED and 26 NOT_RUN leave 38 approvals outstanding. This revalidation of a prior approval adds no new SAM.

### CL S2 and regional authentication on 17 December, evening

- SAM-24786 remains pending functional execution. CL #27 contained 13 full order IDs across nine public prefixes. Preserve the suffix when matching the newly submitted order, an earlier purchase and the search result. The new lookup still requires a fresh order. Samsung Account denied CL FIRST during recovery, so no replacement purchase was attempted.
- SAM-24806 failed again on PDP copyright. All seven stages were captured in `test-results/sam/cl/s2/36e5669b-50b9-4e6e-8af2-baa714553ddd/results.json`. The previous run was `ffeb6338-f80a-4ded-be7d-ba612dbaef21`. Broken image diagnostics now retain the element index, failure reason and browser-exposed response status without resource URLs.
- Windows browser discovery now cross-checks zero-handle, unreadable CIM entries against live process IDs. A verified manual refresh can clear a retained handoff only for the same browser after successful closure. Both CO accounts passed the independent verification cycle. CO and PE passed Jenkins admission checks. These checks add no functional approvals.

### CL #28 and CO #32, 17 December evening

- CL #28 ran the official S2 P1 suite at 7dc4bd73 with no target filter. SAM-24786 passed with a new registered purchase, order CL261217-79097932_2. The test recorded previous orders before checkout, verified both the new order and an earlier one in My Orders, then searched the full number and returned only that purchase. Allure result 819b0034-11e4-4809-85e6-6b2249d6144b-result.json and the matching trace establish the result independently of the final build outcome.
- SAM-24786 moves from PARTIAL and NOT_RUN to IMPLEMENTED and PASS. SAM-24813 moves from FAIL to PASS. Allure result 036b3932-b4f6-4e04-91a6-3b4885af31e2-result.json confirms two distinct saved Hybris IDs matched to shipping and billing. SAM-24811 remains partial pending checkout Edit. The QST inventory now has 122 integral implementations, 20 partial and one locally excluded. The 107 unique approvals include 97 autonomous, four assisted and six controlled or reconciled. Five FAIL, six BLOCKED and 25 NOT_RUN remain.
- CO #32 used 8e5fad44. The sold-out RF32CG5910B1CO accounted for 19 failures. SAM-24882 passed with RT53DG6220S9CO in test-results/sam/co/s2/3b72e291-af7c-4341-9091-851cb15cdb29/results.json. SAM-24893 passed separately with UN65DU8200KXZL in test-results/sam/co/s2/105ab783-6f0a-4e45-8e00-e3f3347f5f0f/results.json. SAM-24920 still needs a Jenkins run of the exact Backoffice ID comparison. The local login stopped before the search. The Addi hold is mapped to RT-806107. These checks add no new CO approvals.

### CL S2 local follow-up after build 28, 17 December

- SAM-24811 passed in 5a39b648-9968-4f42-ba74-5dbf7fc33636. CL_QST_38 row 25 step 1 explicitly specifies a registered shopper, while its generic precondition says guest. The test used the registered account to prove Save and Edit. It reopened Delivery from Payment, checked prefilled values, changed street and number, verified the same shipping ID and unchanged billing ID, checked the address book and removed both test records. No payment was submitted.
- SAM-24817 passed with home delivery and order CL261217-79098267. SAM-24818 passed with pickup and order CL261217-79098372. SAM-24824 passed with order CL261217-79098286 and three installments of CLP 650,493 totaling CLP 1,951,479. All three recorded native UPP business code 100 and a visible confirmation. The inventory retains previous evidence and points to the new local receipts. These repeat approvals do not increase the unique count.
- The QST inventory now has 123 integral implementations, 19 partial and one local exclusion. It records 108 functional passes. Build 28 remains a failed historical run with 24 passes, four failures and three blockers. The local results do not change the Jenkins outcome.

### S2 follow-up, 18 December

- The host entered standby during MX #45. Jenkins aborted the run after 24 results. Local guest runs of SAM-24971, SAM-24972, SAM-24975 and SAM-24988 passed. Their run IDs under test-results/sam/mx/s2 are cd8935a0-656f-40cf-a1cc-81837da017f3, 371c7d26-7287-4857-8e8d-ec1c5204d180, 682baac1-c077-4d47-a34d-56b638f4ca0f and 44e5dfc7-7f12-4d26-9f12-d67a4b45c00d. SAM-25016 remains blocked on the inline delivery control in c71a12fd-062a-44e8-9a6d-c6224cc83a04.
- SAM-25005 remains partial. The original failed checkout on 15 December returned business code 601. The MX S2 Kibana records correlate SM-S936BDBMLTM and MXN 10,000 with backend reference MX261215-79072355 and a Mercado Pago 500 at 13:26:10 UTC. The 39 records in the 24-hour query did not prove successful payment. The PE Pago Efectivo ticket covers a separate method and market.
- The S2 guest run a929b437-78f7-4929-a523-c2ae30420a67 failed on Standard delivery with an S25+ and Fit3. After waiting for both groups to load their defaults, b0d3dd07-4230-437b-828f-46e5e3b077c2 verified the buyer, method and amount and reported BLOCKED for the exact retained attempt. The original marker remained unchanged. No new order was submitted. Only provider reconciliation can resolve the outstanding attempt.
- CO search SAM-24879 passed on PreQA2 in dbe8d0f6-c45f-435c-9ee4-64687d114644. DST mobile SAM-24924 with SM-S938BZTKLTC stopped waiting for the delivery form in 1797601453315-94052. The earlier TV layout failure is still open.
- The S2 keep-alive now checks the active profile menu after its animation. It waits for the existing logout confirmation window before reporting sign-out and rejects conflicting controls. The 15-minute schedule and human verification requirements are unchanged.


## PE S2 Base Store · Jenkins #24 · 18 December 2026

The full P1 job finished with 21 PASS, 5 FAIL and 2 known defects across 28 cases. Build #23 had 26 PASS and the same two known defects. Preserve the earlier successes as history.

- SAM-25057 lost the native card during a checkout re-render and waited for digital wallets. The registered card flow now waits for the exact PE card panel and records the selected mode.
- SAM-25065 left one SM-F741BLBKPEO at 14:55:55.910 UTC. SAM-25075 and SAM-25076 both preserved it. After successful Rewards assertions, the flow now verifies ownership before removing only its own entry and checking the resulting cart.
- SAM-25095 on PE UPP had one user submit. The BIN promotion PE_AUTO_ES_BIN_Percentage_discount_on_cart_1806 reduced PEN 5528.50 to PEN 4978.60. At 14:43:18 UTC submitOrder used the original amount. At 14:43:19 auth-captures used the discounted amount and returned HTTP 500 ValidationError for an amount mismatch. History and detail GETs showed PE261210-79042406_4 with one matching item at PEN 4978.60. TEMPORARY alone does not fail the case. Payment rejection and missing confirmation remain unresolved. The trace is the Allure attachment 0f4730ea-3202-413e-aaf7-b560108fbbe4-attachment.zip. Reconcile this attempt before rerunning. No existing payment RT covers this error.
- SAM-25099 depends on the validated receipt from SAM-25095 in this campaign. No second submit was made. Both direct and UPP card receipts still require matching order identity, amount, SKU and visible confirmation from the same execution.
- SAM-25096 and SAM-25097 retained the original rejection evidence for RT-806097 and RT-806098 respectively.

In the local S2 follow-up, SAM-25065 and SAM-25075 passed in sequence. SAM-25076 reached the trade-in dialog but the brand list stopped accepting pointer input. The registered SAM-25057 reached the native card, submitted once and reproduced the UPP HTTP 500 amount rejection with PE261218-79107853_3. The alert was captured on the payment screen. This is a different failure from the wallet timeout in #24. Keep the rejection distinct from the two existing payment tickets.

SAM-25076 passed locally in PE S2 after the automation waited for the Ecocanje instructions before selecting the device and for the applied service before reload. One service POST returned HTTP 200. The TV UN65DU8200GXPE retained the quoted PEN 50 discount after reload (2799 to 2749). The run restored the initially empty QA cart. See test-results/sam/pe/s2/a8fab6de-a96f-4faa-8c37-61ef2731a057/results.json. This preserves the separate #24 result. The alternate S25 SM-S931BDBMLTP could not reach card payment in either Bagua or Miraflores because checkout explicitly declined delivery to the region.

## MX S2 Base Store · Jenkins #46 · 18 December 2026

All 29 official P1 cases reported. The final result was FAILURE with 25 PASS, 1 FAIL and 3 BLOCKED. SAM-25016 reproduced an inline mobile delivery CTA (0/1/0). SAM-25004 and SAM-25005 retained earlier payment reconciliation holds. Neither hold proves a new PayPal or Cash failure.

SAM-25010 selected Standard while the second deliverymodes GET was still pending. Both groups then rendered Next Day. No order was submitted in the failed Jenkins case. The fix waits for the default of each group and retains a valid Next Day selection when every group already has it. The local command MX_QST_TRACKING_CREATE_ORDER=1 npm run sam -- SAM-25010 --env=S2 --new-order --headless passed in 2.6 minutes, including confirmation and guest tracking of MX261218-79108104. See test-results/sam/mx/s2/3c606730-9286-425d-ab24-c01338af6e8f/results.json. A full Jenkins rerun requires a fresh two-account bundle.

### PE S2 registered card and MX S2 order history follow-up on 18 December

PE SAM-25057 (My Orders page) used UN65DU8200GXPE with delivery to Miraflores for one diagnostic run. The preparation and cart matched at PEN 2836.76. One click produced two submitOrder calls around one UPP auth-captures call. All returned HTTP 200. The checkout remained on payment without a visible receipt. A GET proved the new matching item and total on PE261218-79107853_9. The order was TEMPORARY and the payment outcome was unproven. The 65 matching Kibana records did not establish payment approval. Keep this attempt separate from the earlier HTTP 500. Do not repeat it without reconciliation. The diagnostic SKU and district are not new defaults.

The PE UPP recorder now watches for transient checkout messages and attaches the ordered HTTP stages with allowlisted business codes. This requires runtime verification on a subsequent attempt. Local evidence is under test-results/sam/pe/s2/5d180ec3-32ad-46e4-80af-c1f34bcde359 and test-results/qst-followup/pe24-order2.

MX DST SAM-24966 (My Orders page) reached the account history after renewed login. The initial cart contained existing products. The test preserved them before checkout. See test-results/dst/mx/base_store/p2/1797611908153-37912/results.json.

### CL S2 official P1 build 30 (2026-12-18)

Jenkins reached the 75-minute pipeline limit after Playwright had finished 31 cases. The workspace results.json under test-results/jenkins/cl-qst recorded 26 passes, 3 failures and 2 skips requiring investigation. The summed duration of non-skipped cases grew from 2,525 seconds in build 29 to 3,382 seconds. SAM-24786 (place an order and look up current and previous orders) increased from 187 to 407 seconds. Its trace and those for SAM-24822 (registered card payment) and SAM-24826 (order confirmation screen) each show a 120-second wait before authenticated order reconciliation.

The full unfiltered CL S2 official P1 pipeline now has 120 minutes including report generation. Targeted jobs, EPP and individual test deadlines are unchanged. Check with `node --test governance/tests/coJenkinsLane.test.cjs governance/tests/coJenkinsPreqa.test.cjs`. A completed full run with published reports is still required to verify CI headroom.
