# DST evolution — 4 December 2026

Baseline: `8bbb1ca`. The local matrix contains 362 official SAMs: **123 IMPLEMENTED (33.98%), 94 PARTIAL, 134 NOT_IMPLEMENTED, 11 statically BLOCKED**. Runtime is separately **16 PASS, 5 FAIL, 10 BLOCKED, 331 NOT_VERIFIED**. These are historical consolidated results, not a new campaign approval. The detailed source still has 143 Critical/P1, 218 High/P2 and one unassigned row; the prior 144-P1 model is not silently rewritten.

## Current prerequisites

Read-only S2 Commerce `currentConfig` requests returned **HTTP 503 and HTML maintenance content in MX, PE, CO and CL**. E2E is suspended, including SAM-24969; it has not been retried against the unchanged outage. Latest Base Store keep-alive metadata reports six identities UNPROVEN/VERIFICATION_FAILED; EPP reports four COMMERCE_CONTENT_NOT_RENDERED observations. These observations do not prove expired credentials or revoked entitlement. No renewal was started because of maintenance. No healthy session, keep-alive, lock owner or authenticated state was modified.

The operator reported a newly authenticated PreQA2 context. Its four market lanes are not yet all established, and the normal lane setup encountered a busy market owner. No lock was forced and no second login was opened. Access/session readiness is not counted as an official DST business PASS.

Manual MX payment evidence supplied for RT-796124 covers conventional credit card and Mercado Checkout Pro credit/debit. It is retained as operator evidence only: no automated PASS, automatic order submission, Cash approval or new provider-defect classification is inferred. No payment/order/CronJob is authorised in this round.

## Block 1 — MX mobile P1

SAM-25016 was PARTIAL because the QST journey proved only Cart. The new canonical DST spec reuses the existing mobile context, registered-cart setup and strict sticky helper on **both Cart and Checkout**, including multiple scroll positions. MX resolves its existing native Delivery `Continuar` control; other markets' reviewed controls are unchanged. It never clicks Payment.

The official detailed source explicitly requires sticky checkout on Cart and Checkout and permits registered/guest users. Step/result hashes are recorded in the existing DST registry. Static status becomes IMPLEMENTED; execution remains NOT_VERIFIED. No QST spec or assertion was changed.

Validation: 27 focused summary/static-contract tests PASS, single-SAM discovery PASS, architecture/official/business-step gates PASS. This is not a storefront PASS.

## Block 2 — existing Quick Wins runnable through the official command

Eleven existing canonical Quick Wins specs were missing from the standard DST runner registry. Prior execution used local drivers; the missing binding prevented selecting those same cases with `npm run dst:<market>`. Explicit reviewed entries now select their existing DST specs, market, Base Store and detailed-source priority. No QST fallback or business-assertion change was introduced.

Bound IDs: MX SAM-24973/24989/24990; PE SAM-25082/25083/25092/25108; CO SAM-24899/24900; CL SAM-24793/24810. Their actual historical results and static classifications are unchanged. Binding metadata NOT_VERIFIED is not a replacement for the local runtime history.

Validation: **15 binding/static-contract tests PASS**, plus actual discovery of all **11** cases in their five market/priority groups. Payment/order flags remain zero even when the parent environment supplies opt-in values; wrong store/priority selection is rejected. This block improves executable coverage, not the number of fully implemented business cases.

Subsequent functional blocks and final consolidated counts are recorded below after validation. Original MX WIP, internal exports and session/runtime artifacts remain excluded from publication.
