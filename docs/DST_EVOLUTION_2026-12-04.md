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
