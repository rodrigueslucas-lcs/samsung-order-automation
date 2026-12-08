# DST continuation — 2026-12-08

Source delivery: `83e1ac88963c2f4e41175e60cc1d496e533f7cd6`, published to origin and independently verified. Final pull was already up to date. Prior runtime evidence remains in `DST_180_EXPANSION_2026-12-07.md`.

## Consolidated official scope

362 unique SAMs; 156 IMPLEMENTED (43.09%), 86 PARTIAL, 109 NOT_IMPLEMENTED, 11 statically BLOCKED. The 180 objective is not achieved; incomplete official clauses were not promoted. Functional status: 43 PASS, 13 FAIL, 20 BLOCKED, 286 NOT_VERIFIED.

| Market | Implemented / official | PASS | FAIL | BLOCKED | NOT_VERIFIED |
| --- | ---: | ---: | ---: | ---: | ---: |
| MX | 35/92 | 10 | 5 | 5 | 72 |
| PE | 41/92 | 10 | 3 | 4 | 75 |
| CO | 38/89 | 14 | 2 | 4 | 69 |
| CL | 42/89 | 9 | 3 | 7 | 70 |

Static priority: 83/143 Critical, 73/218 High, 0/1 Assign Priority; retain the historical 144-P1 discrepancy. Implementation does not establish runtime approval.

## New actual runtime

- PE SAM-25063: FAIL. Native quantity mutation succeeded and the trace records the actual Spanish notification "La cantidad ha sido actualizada." The official export quotes "Product quantity has been updated". The assertion was preserved pending operator clarification on localized equivalence; there was no authentication failure. Evidence: `test-results/dst/pe/base_store/p2/1796729958723-43256`. No second identical attempt or removal was submitted after this failure.
- CL SAM-24798: BLOCKED by eligible promotion mass. All four native cart GETs expose zero applied promotion rules, descriptions and fired messages despite a nonzero discount. The scenario requires a public applied promotion message; a discount alone is insufficient. Raw Playwright FAIL remains at `test-results/dst/cl/base_store/p2/1796730066017-43256`. No arbitrary SKU, coupon or invented expected message was substituted.

## Availability and sessions

December 8 public Commerce API probes returned HTTP 200 for all four markets, without the maintenance signature. The existing keeper subsequently reported all six Base Store slots RECOVERED (11:41 UTC), and EPP MX/CO/CL REFRESHED (11:38 UTC); PE EPP remains CORPORATE_ACTIVATION_REQUIRED. These are keeper observations, not a claim that future sessions cannot expire. No duplicate login was initiated, no human gate was bypassed, and no authentication source was changed.

## Validation and publication

The source delivery passed the integral refactor gate (2100 governance, 4 Executive reporting, 39 MX reporting), final architecture validation, 66 final affected-component tests and canonical discovery. No new source changes in this continuation: only additional actual runtime and sanitized evidence. No full campaign, payment, order or CronJob was executed. Original five MX WIP hashes and internal documents/exports remain local.

## Remaining prerequisites

Approved public-promotion mass is needed for CL. PE quantity requires clarification of the quoted English versus observed Spanish notification contract before an assertion change. Earlier VAT PE evidence (native tax 837.31 PEN without a VAT row), MX EPP render failure, CL checkout sticky failure and missing CL EPP tooltip remain unresolved; no broad timeout or auth explanation was substituted. Other expansion groups still require observed native contracts/approved fixtures or official financial/back-office requirements documented in the prior report.
