# DST evolution — 4 December 2026

Baseline: `8bbb1ca`. The local matrix contains 362 official SAMs: **123 IMPLEMENTED (33.98%), 94 PARTIAL, 134 NOT_IMPLEMENTED, 11 statically BLOCKED**. Runtime is separately **16 PASS, 5 FAIL, 10 BLOCKED, 331 NOT_VERIFIED**. These are historical consolidated results, not a new campaign approval. The detailed source still has 143 Critical/P1, 218 High/P2 and one unassigned row; the prior 144-P1 model is not silently rewritten.

## Current prerequisites

Initial read-only S2 Commerce `currentConfig` requests returned **HTTP 503 and HTML maintenance content in MX, PE, CO and CL**. E2E was suspended while that signature persisted. After the operator reported completed authentication, a new check returned **HTTP 200 in all four markets** and targeted E2E resumed. Initial inconclusive keep-alive observations were not interpreted as expired credentials, and no renewal was started because of maintenance. Healthy sessions, keep-alive and lock ownership were preserved.

The operator authenticated PreQA2. After waiting for the normal market owner, the existing lane setup reused all four market tabs; fresh health navigation proved **4/4 HTTP 200** without a second login. Access/session readiness is not counted as an official DST business PASS. Base Store verification subsequently proved all six identities healthy/recovered; CL was also verified independently without login.

Manual MX payment evidence supplied for RT-796124 covers conventional credit card and Mercado Checkout Pro credit/debit. It is retained as operator evidence only: no automated PASS, automatic order submission, Cash approval or new provider-defect classification is inferred. No payment/order/CronJob is authorised in this round.

## Block 1 — MX mobile P1

SAM-25016 was PARTIAL because the QST journey proved only Cart. The new canonical DST spec reuses the existing mobile context, registered-cart setup and strict sticky helper on **both Cart and Checkout**, including multiple scroll positions. MX resolves its existing native Delivery `Continuar` control; other markets' reviewed controls are unchanged. It never clicks Payment.

The official detailed source explicitly requires sticky checkout on Cart and Checkout and permits registered/guest users. Step/result hashes are recorded in the existing DST registry. Static status becomes IMPLEMENTED; execution remains NOT_VERIFIED. No QST spec or assertion was changed.

Validation: 27 focused summary/static-contract tests PASS, single-SAM discovery PASS, architecture/official/business-step gates PASS. This is not a storefront PASS.

## Block 2 — existing Quick Wins runnable through the official command

Eleven existing canonical Quick Wins specs were missing from the standard DST runner registry. Prior execution used local drivers; the missing binding prevented selecting those same cases with `npm run dst:<market>`. Explicit reviewed entries now select their existing DST specs, market, Base Store and detailed-source priority. No QST fallback or business-assertion change was introduced.

Bound IDs: MX SAM-24973/24989/24990; PE SAM-25082/25083/25092/25108; CO SAM-24899/24900; CL SAM-24793/24810. Their actual historical results and static classifications are unchanged. Binding metadata NOT_VERIFIED is not a replacement for the local runtime history.

Validation: **15 binding/static-contract tests PASS**, plus actual discovery of all **11** cases in their five market/priority groups. Payment/order flags remain zero even when the parent environment supplies opt-in values; wrong store/priority selection is rejected. This block improves executable coverage, not the number of fully implemented business cases.

## Block 3 — complete Guest Rewards journeys, MX P1 and PE P2

Official SAM-24975 (MX/P1) and SAM-25066 (PE/P2) require actual Rewards text and hovered tooltip on Cart, Checkout and Payment. The new DST-owned guest context starts with empty browser state and requires the native exact-market users/current response to prove anonymous identity. It never loads a registered session, renews auth or invokes Account login.

Existing complete MX/PE guest journeys are reused through optional awaited stage-observer hooks. With no observer, their actions remain unchanged for existing QST consumers. The shared strict Rewards assertion proves rendered tooltip membership/points content at all three causal stages. Missing/reordered stages or missing tooltip fail. Guards block orders, payments, profile persistence, BackOffice/Cron writes and Account navigation; cart delivery-address entry is allowed. The owned context closes in finally.

MX was PARTIAL; PE was NOT_IMPLEMENTED. Both now have complete static contracts, canonical targeted specs and official step/result hashes. MX **SAM-24975 passed in real DST runtime**; PE remains NOT_VERIFIED until its targeted run completes. Technical validation: **31 focused guest/phase2/Rewards/assertion tests PASS**, including default-journey preservation and early abort when a required stage fails. Discovery finds both individual cases.

## First resumed runtime block — MX Base Store P1

Artifact: `test-results/dst/mx/base_store/p1/1796412812415-50316/results.json`. One worker, zero retries, no payment/order/Cron.

| SAM | Actual result | Evidence |
| --- | --- | --- |
| SAM-24969 | PASS | A06 Azul Claro/64 GB, native price 2599; Add HTTP 200; exact-SKU quantity 1→2 persisted after cart reload. Real CDP trace archived. |
| SAM-24975 | PASS | Native anonymous identity plus Rewards text/hovered tooltip on all three stages. |
| SAM-25016 | FAIL | Cart sticky passed; native Checkout Continue is not inside a sticky/fixed control. Strict assertion preserved; no known-defect waiver invented. |
| SAM-24990 | PASS | Registered native Contact field assertions and transition. |

The old Fold6 404, A06 legacy-attribute selector failure and S2-maintenance FAILs remain historical evidence. SAM-24969's active A06 cutover is now functionally proven. Historical phase2 metadata still reports eight earlier pilot PASS, but seven corresponding raw artifact paths are absent locally; they are not manufactured into new runtime approvals or erased from history.

Remaining runtime outcomes and final consolidated counts are recorded below after completion. Original MX WIP, internal exports and session/runtime artifacts remain excluded from publication.

## Block 4 — evidenced native controls in CO EPP and CL saved addresses

CO SAM-24931 originally searched for a service-tooltip image that is not the native programme information layout. The real cart has loaded installment/delivery images (`.offers-wrapper img.offers-icon`) beside explanatory text. The CO/EPP adapter now requires these actual loaded images and meaningful information text; all seven cart clauses remain mandatory. Other market/store selectors are unchanged. This is independent of the known service-tooltip defect. Targeted rerun: **PASS**, `test-results/dst/co/epp/p1/1796415306600-38960/results.json`.

CL SAM-24812 uses the same approved SKU, whose actual S2 buying action is **PREVENTA**. The detailed saved-address definition permits any product. Only this reviewed DST registry row explicitly opts into that native action; S1, other markets and normal QST defaults retain their previous behavior. No product substitution, timeout increase or order submission was added.

The next real CL run revealed three valid same-commune saved addresses, one already checked. A commune is not an address identifier. The DST address journey now preserves the uniquely checked matching destination; zero/multiple checked choices still fail, and no arbitrary first address/profile write is permitted. Other helper consumers retain the unique-address default. Targeted SAM-24812 rerun: **PASS**, `test-results/dst/cl/base_store/p1/1796416376735-17292/results.json`. Earlier raw failures remain available.

Technical verification of this block: **15 focused tests PASS**, covering real HTML information images, missing/broken icons, explicit preorder scope and unchanged defaults, ambiguous saved-address rejection and unique existing selection. Full structural/discovery/reporting gate is recorded in the final validation section.

## Additional runtime findings

| Country/store | SAM | Latest reviewed result | Actual evidence and remaining dependency |
| --- | --- | --- | --- |
| CO Base Store | SAM-24900 | PASS | `1796415229650-38960`: unchanged Contact assertions/timeout passed. Earlier dynamic-form GET was still pending; a new read-only native schema request returned 200 before retry. |
| CO EPP | SAM-24929 / SAM-24930 | BLOCKED | Raw Playwright FAIL retained in `1796413614056-44444`: approved staging programme PLP absent. Actual header links target Production; they were not followed or rewritten into invented staging URLs. Need approved staging PLP containing the controlled product and eligible variant. |
| PE Base Store P2 | SAM-25083 | PASS | `1796413816406-44444`: native Contact fields and transition. |
| PE Base Store P2 | SAM-25066 | BLOCKED | Same artifact preserves raw FAIL: Cart/Checkout guest Rewards passed, but native delivery-mode POST returned HTTP 500 twice before Payment. Third-stage Rewards remains unproven. No automatic resubmit/timeout increase. |

MX EPP activation was completed using the operator-provided one-time code only in transient process memory. Native refresh then returned **READY**, capturing the current owned programme browser without another login. The code is not stored in project files or reports. CL EPP also returned READY after the actual requested human challenge; CO EPP identity was proven by its real cart scenario. PE Samsung Account login completed, but the programme still requires corporate activation; its owned terminal-attempt window closed automatically. Do not repeat that activation without new authorised entitlement information.

## Canonical P1 execution gaps closed

The static matrix also includes previously reconciled QST business implementations that have no canonical DST runner binding. A targeted registry comparison found 41 such implemented rows; this is not a new global scope audit. Discovery of QST is not DST runtime approval.

SAM-24995 (MX Base Store), SAM-25088 (PE Base Store) and SAM-25034 (MX EPP) now have individual canonical DST specs, with detailed-source hashes. The first two reuse the same empty-state, native-anonymous-identity context and existing guest Delivery journeys. MX additionally fills the existing valid postal-address fixture before proving the Save option absent; both require the actual Delivery container before any absence assertion. No registered session or profile write is allowed. MX EPP reuses native programme proof and its mandatory Contact helper, including prefilled registered email and causal transition to Delivery.

Technical validation: **21 focused tests PASS**, including exposed Save controls, missing Delivery, failed postal lookup, unknown SAM, missing contact fixture and missing transition; discovery finds all three individually. These bindings do not themselves increase static implementation counts or imply runtime PASS.

Targeted source review of CO SAM-24942 instead found a real gap: its detailed export explicitly requires Purchase (Company), while the current shared contact helper checks Persona Natural. The local matrix is corrected from IMPLEMENTED to PARTIAL until an approved company/document fixture and native company controls are proven. QST behavior is unchanged. Gross static additions are three; the corrected net static total is **125/362 (34.53%)**, rather than hiding that existing gap.

## Completed queued runtime — reviewed 7 December

All entries below refer to actual 4 December isolated DST runs; no later session check rewrites those historical outcomes.

- MX EPP SAM-25032 and SAM-25033: PASS, `test-results/dst/mx/epp/p2/1796417458052-47492/results.json`.
- CO EPP SAM-24940 and SAM-24941: PASS, `test-results/dst/co/epp/p2/1796416779271-47492/results.json`.
- MX Base Store SAM-24995: PASS, `test-results/dst/mx/base_store/p1/1796418010403-55860/results.json`.
- PE Base Store SAM-25088: PASS, `test-results/dst/pe/base_store/p1/1796418262460-55860/results.json`.
- MX EPP SAM-25020/25021: BLOCKED by missing approved programme PLP; raw FAIL retained in `1796417872884-55860`. No invented staging URL.
- CL EPP SAM-24852/24853/24855: BLOCKED by stock. Native product API reports configured SM-S918BZKILTL `outOfStock` with level -18; PDP says Agotado, and the two checkout validation responses contain stock errors. Raw three FAILs retained in `1796417025800-47492`. Further tests requiring this fixture were removed from the pending queue, not silently skipped in Playwright.
- MX EPP SAM-25034: FAIL before Contact because the bounded programme PDP GET recovery did not render storefront content (`1796418414185-55860`). Mandatory Contact is still unproven at runtime.
- MX EPP SAM-25023: BLOCKED by native programme identity requirement; no code/login retry. SAM-25024: raw 420000ms timeout remains FAIL pending causal evidence (`1796418519282-55860`); it is not labelled an environmental outage just because another TC had an identity error.
- PE Base Store SAM-25059: BLOCKED when persisted identity could not be proven (`1796419615802-55860`); DST did not initiate renewal.
- CO EPP SAM-24946: FAIL at absent native NEW_ADDRESS mode after Delivery navigation (`1796419740336-55860`), with programme-specific read-only diagnosis pending. No selector replacement or timeout increase based only on the failure.

On 7 December, fresh public read-only S2 users/current requests returned HTTP 200 without SAP maintenance in all four markets. This is API availability, not proof that every identity is valid. Passive keep-alive results now differ from 4 December: MX Base FIRST was HEALTHY; MX/CO SECOND were WAITING_PRIMARY; PE/CL Base FIRST were UNPROVEN, CO FIRST HUMAN_REQUIRED; MX EPP maintenance-unproven, PE corporate activation blocked, CO EPP REFRESHED, CL EPP HUMAN_REQUIRED. Existing owners/challenges were preserved; no blanket refresh or new human challenge was triggered by this review.

## Technical validation

The pending **full `repo:refactor:gate` passed**: architecture/boundary audits, official scope and steps, four-market QST/DST discovery, **2039 governance tests PASS / 0 FAIL**, Executive reporting **4 PASS**, MX runtime/reporting **39 PASS**. These are technical results, not QST storefront campaign approval.

Final new P1 contracts/guest hooks/static-registry validation: **34 PASS / 0 FAIL / 0 SKIP**, plus all three new individual discoveries and a fresh architecture validation PASS. The new P1 test file was added after the integral run started, so its focused result is reported separately, not included in the 2039 count. The five original MX WIP files remained byte-for-byte unchanged.

## Consolidated coverage (local matrix)

Baseline 123/362 implemented (33.98%); current **125/362 (34.53%)** after three complete static additions and the evidenced CO Company gap correction. Remaining static: 93 PARTIAL, 133 NOT_IMPLEMENTED, 11 BLOCKED. Static implementation is not functional homologation.

Runtime baseline: 16 PASS, 5 FAIL, 10 BLOCKED, 331 NOT_VERIFIED. Current results are below; BLOCKED classifications retain their original Playwright failures and exact prerequisites.

| Country | Static implemented | PASS | FAIL | BLOCKED | NOT_VERIFIED |
| --- | ---: | ---: | ---: | ---: | ---: |
| MX | 30 | 9 | 5 | 5 | 73 |
| PE | 35 | 10 | 1 | 4 | 77 |
| CO | 29 | 8 | 3 | 4 | 74 |
| CL | 31 | 3 | 0 | 6 | 80 |

| Country / store / official priority | Implemented / scope | PASS | FAIL | BLOCKED | NOT_VERIFIED |
| --- | ---: | ---: | ---: | ---: | ---: |
| CL / Base Store / Critical | 15/31 | 3 | 0 | 2 | 26 |
| CL / Base Store / High | 4/22 | 0 | 0 | 0 | 22 |
| CL / EPP / Critical | 5/7 | 0 | 0 | 1 | 6 |
| CL / EPP / High | 7/29 | 0 | 0 | 3 | 26 |
| CO / Base Store / Critical | 16/28 | 4 | 2 | 0 | 22 |
| CO / Base Store / High | 4/26 | 1 | 0 | 2 | 23 |
| CO / EPP / Critical | 4/6 | 1 | 0 | 2 | 3 |
| CO / EPP / High | 5/29 | 2 | 1 | 0 | 26 |
| MX / Base Store / Critical | 16/30 | 6 | 2 | 0 | 22 |
| MX / Base Store / High | 4/26 | 0 | 1 | 2 | 23 |
| MX / EPP / Assign Priority | 0/1 | 0 | 0 | 0 | 1 |
| MX / EPP / Critical | 5/7 | 1 | 1 | 2 | 3 |
| MX / EPP / High | 5/28 | 2 | 1 | 1 | 24 |
| PE / Base Store / Critical | 13/28 | 7 | 0 | 1 | 20 |
| PE / Base Store / High | 8/27 | 3 | 1 | 3 | 20 |
| PE / EPP / Critical | 5/6 | 0 | 0 | 0 | 6 |
| PE / EPP / High | 9/31 | 0 | 0 | 0 | 31 |

Official priority remains **143 Critical/P1** (79 implemented), **218 High/P2** (46 implemented), plus **one unassigned**. The legacy 144-P1 discrepancy is preserved. Historical phase2 metadata and the 11 Quick Wins outcomes were not replaced by discovery.

## Future targeted execution

Use Git Bash after the relevant identity, approved fixture and API prerequisites are actually proven. Do not execute the stock-, identity-, PLP- or Company-blocked cases unchanged. Commands never authorise payment/order submission:

```bash
DST_ENVIRONMENT=S2 BROWSER_MODE=headed npm run dst:mx -- --store BASE_STORE --priority P1 --ids SAM-24995
DST_ENVIRONMENT=S2 BROWSER_MODE=headed npm run dst:pe -- --store BASE_STORE --priority P1 --ids SAM-25088
DST_ENVIRONMENT=S2 BROWSER_MODE=headed npm run dst:mx -- --store EPP --priority P1 --ids SAM-25034
DST_ENVIRONMENT=S2 BROWSER_MODE=headed npm run dst:co -- --store EPP --priority P2 --ids SAM-24946
```

Approved cases need no redundant rerun. Next work is the evidence-based CO programme Delivery contract, causal MX EPP rendering/timeout diagnosis, approved MX/CO programme PLPs and CL stock replacement from an authorised fixture catalogue. PE corporate activation and CO Company fixture remain external dependencies. Remaining canonical P1 bindings must be reconciled with their official requirements before runtime; direct QST fallback is prohibited.

## CO readiness follow-up and publication

The retained SAM-24946 trace proves that native Shipping/Billing/Options schema reads were still pending when the early 5-second input-count assertion failed. The helper already had a 30-second wait for the visible native label, but it ran after that assertion. The follow-up moves that existing visibility wait before uniqueness. No selector, business assertion or timeout value changes; Shipping/Billing readbacks and unchecked Save controls remain required.

**Six focused regressions PASS**, including a real local HTML fixture whose native address mode appears asynchronously after the shorter count deadline, hidden Material input selection and rejection of unrelated modes. This is an offline technical proof, not a storefront PASS. On 7 December the read-only runtime diagnostic could not acquire the existing CO EPP owner for five minutes; no browser/business scenario started in that waiting attempt, no forced unlock, no takeover or authentication renewal. SAM-24946 therefore retains its original FAIL until a real targeted rerun is possible.

This evolution round executed **28 distinct SAMs**, with latest reviewed outcomes **14 PASS, 4 FAIL, 10 BLOCKED**. Repeated attempts after new evidence and their original failures remain in the artifact indices; readiness/discovery/diagnostic work is not counted as a business TC.

Publication: `7decb4f`, `eea1340`, `c0b41a1` and `ab4ce9f` were pushed to origin on the requested branch. The small CO readiness follow-up is published separately; use the Git history for its immutable SHA. No corporate remote access, credentials, sessions, official CSV exports, internal matrix or original MX WIP is included.
