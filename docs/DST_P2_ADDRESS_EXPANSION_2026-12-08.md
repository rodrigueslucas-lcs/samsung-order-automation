# DST P2 — address expansion — 2026-12-08

## Tracking boundary

Only the 218 official P2 IDs are included in every progress indicator below. P1/QST and the unassigned-priority discrepancy are excluded. The full local source matrix and historical evidence remain intact; no independent QST/P1 audit was started and no QST implementation was changed. This report supersedes earlier mixed P1+P2 expansion indicators.

Baseline: `a3d93f2`. First functional block published as `60070ab206c1f635ce5e39b2eef7bb144b097ae5`.

## Static implementation

| P2 metric | Before | Current |
| --- | ---: | ---: |
| Official P2 SAMs | 218 | 218 |
| IMPLEMENTED | 73 (33.49%) | 83 (38.07%) |
| PARTIAL | 37 | 31 |
| NOT_IMPLEMENTED | 108 | 104 |

10 P2 SAMs completed: six PARTIAL conversions and four previously NOT_IMPLEMENTED. Implementation and technical discovery do not establish functional approval.

| P2 SAM | Market / store | Previous static status | Completed contract |
| --- | --- | --- | --- |
| SAM-25036 | MX / EPP | PARTIAL | Native saved selection, Home delivery, persisted ID/street and Payment summary |
| SAM-25043 | MX / EPP | NOT_IMPLEMENTED | Saved-address Payment proof → native Delivery Edit → distinct approved new address → persisted Payment summary |
| SAM-25093 | PE / Base Store | PARTIAL | Saved-address Payment proof → native Delivery Edit → distinct approved new address → persisted Payment summary |
| SAM-25130 | PE / EPP | PARTIAL | Shipping and Billing Save with dual backend persistence and owned cleanup |
| SAM-25136 | PE / EPP | PARTIAL | Saved-address Payment proof → native Delivery Edit → distinct approved new address → persisted Payment summary |
| SAM-24944 | CO / EPP | NOT_IMPLEMENTED | Native saved selection, Home delivery, persisted ID/street and Payment summary |
| SAM-24945 | CO / EPP | PARTIAL | Shipping and Billing Save with dual backend persistence and owned cleanup |
| SAM-24951 | CO / EPP | NOT_IMPLEMENTED | Saved-address Payment proof → native Delivery Edit → distinct approved new address → persisted Payment summary |
| SAM-24856 | CL / EPP | PARTIAL | Shipping and Billing Save with dual backend persistence and owned cleanup |
| SAM-24862 | CL / EPP | NOT_IMPLEMENTED | Saved-address Payment proof → native Delivery Edit → distinct approved new address → persisted Payment summary |

## P2 distribution

| Market | Store | Implemented before | Implemented now | Official P2 total | PASS | FAIL | BLOCKED | NOT_VERIFIED |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| CL | Base Store | 7 | 7 | 22 | 2 | 2 | 1 | 17 |
| CL | EPP | 12 | 14 | 29 | 1 | 1 | 3 | 24 |
| CO | Base Store | 8 | 8 | 26 | 2 | 0 | 2 | 22 |
| CO | EPP | 9 | 12 | 29 | 6 | 1 | 0 | 22 |
| MX | Base Store | 7 | 7 | 26 | 0 | 1 | 2 | 23 |
| MX | EPP | 7 | 9 | 28 | 2 | 2 | 1 | 23 |
| PE | Base Store | 11 | 12 | 27 | 3 | 4 | 3 | 17 |
| PE | EPP | 12 | 14 | 31 | 0 | 0 | 0 | 31 |

## Technical proof and safety

- Shared native address/cart GET readback retains the exact current-market/programme identity, rejects redirected/foreign responses and never attaches customer DTOs or headers.
- Selected address proof uses the actual native radio ID when available, plus visible street evidence; duplicate street text cannot choose another account record. Valid native one-line CO addresses no longer fail an invented mandatory-line-2 prerequisite.
- Switch cases prove the initial saved destination on Payment, follow native Delivery Edit, require an approved distinct new-address fixture, and prove the final persisted address plus collapsed summary. A pickup method cannot substitute for Home delivery. The native PE per-delivery-group mode is validated for every group, with contradictory legacy or pickup data rejected.
- Save cases require both native Shipping/Billing controls and two distinct newly persisted backend records. Partial save, ambiguous ownership, stale UI and missing Billing fail. Cleanup may delete only newly witnessed IDs matching this run; original customer records and defaults are protected. Failed cleanup remains visible together with the original failure; DELETE is never blindly retried.
- Profile writes stay disabled by default. Future explicit `ALLOW_PROFILE_WRITE=1` is honored only for an exclusively reviewed write-case selection; discovery stays read-only, mixed write/read selections are rejected, and payment/order guards remain zero. No profile-write case is executed in this round.

65 focused tests PASS; final architecture PASS; all ten affected P2 cases discovered, with shared adapter discovery also checked. The integral `npm run repo:refactor:gate` passed: 2,136 governance tests, four Executive reporting tests and 39 MX reporting tests; zero failures/skips. The bundled QST regression contracts/discovery ran unchanged; this was not the deferred independent QST/P1 coverage audit. No full business campaign, payment, order or CronJob is authorized or executed.

## Actual P2 runtime

| SAM | Latest completed raw execution | Evidence |
| --- | --- | --- |
| SAM-24944 | FAIL | `test-results/dst/co/epp/p2/1796749983723-50844` |
| SAM-25093 | FAIL | `test-results/dst/pe/base_store/p2/1796751996139-41684` |

Consolidated P2 runtime totals: 16 PASS / 11 FAIL / 12 BLOCKED / 179 NOT_VERIFIED. Baseline: 16 / 9 / 12 / 181. No historical PASS was reexecuted.

The initial CO attempt exposed the one-line DTO assumption; the corrected revalidation failed earlier on the approved PDP navigation, preserving the raw failure without asserting an environment/auth cause. PE initial execution exposed duplicate street labels; native radio IDs were proven against four actual address records and used to disambiguate. The next PE attempt exposed the native per-group delivery-mode schema; this was corrected with strict positive/negative contracts. Final PE revalidation failed before Checkout on the approved PDP: HTTP 200 was recorded, but DOMContentLoaded navigation timed out. This does not prove expired authentication or global unavailability; no further identical retry was made. All raw failures and intermediate traces remain in local history. Normal market leases were released automatically. Existing VAT PE, MX EPP rendering, CL sticky and CL tooltip evidence was not overwritten or retried.

## Dependencies and future validation

- Existing authenticated programme access, actual saved-address records and an approved new fixture distinct from the selected record are required. No replacement street, SKU, coupon or entitlement is invented.
- The three new P2 Save cases require an explicitly authorized future profile-write run. They remain NOT_VERIFIED; mock/native DOM tests do not grant approval.
- PE EPP corporate activation remains an external prerequisite. WMC/PreQA2 is not required by this address block; no bootstrap or renewal was attempted.
- Remaining Save/Edit scenarios still need their complete native prefilled-edit/Save contract; they were not promoted merely because Save is now implemented.

Read-only targeted examples:

```bash
DST_ENVIRONMENT=S2 BROWSER_MODE=headed npm run dst:mx -- --store EPP --priority P2 --ids SAM-25036,SAM-25043
DST_ENVIRONMENT=S2 BROWSER_MODE=headed npm run dst:pe -- --store BASE_STORE --priority P2 --ids SAM-25093
DST_ENVIRONMENT=S2 BROWSER_MODE=headed npm run dst:pe -- --store EPP --priority P2 --ids SAM-25136
CO_EPP_ALLOW_PRIMARY_MARKETING=1 DST_ENVIRONMENT=S2 BROWSER_MODE=headed npm run dst:co -- --store EPP --priority P2 --ids SAM-24944,SAM-24951
DST_ENVIRONMENT=S2 BROWSER_MODE=headed npm run dst:cl -- --store EPP --priority P2 --ids SAM-24862
```

Future profile-write validation, only after explicit QA authorization and separate from read-only selections:

```bash
ALLOW_PROFILE_WRITE=1 DST_ENVIRONMENT=S2 BROWSER_MODE=headed npm run dst:pe -- --store EPP --priority P2 --ids SAM-25130
ALLOW_PROFILE_WRITE=1 CO_EPP_ALLOW_PRIMARY_MARKETING=1 DST_ENVIRONMENT=S2 BROWSER_MODE=headed npm run dst:co -- --store EPP --priority P2 --ids SAM-24945
ALLOW_PROFILE_WRITE=1 DST_ENVIRONMENT=S2 BROWSER_MODE=headed npm run dst:cl -- --store EPP --priority P2 --ids SAM-24856
```

Run one market/account/cart at a time using the existing leases. Internal Zephyr exports, sessions, runtime artifacts and the original five MX WIP files are excluded from publication. No new block or QST/P1 audit starts automatically after this delivery.
