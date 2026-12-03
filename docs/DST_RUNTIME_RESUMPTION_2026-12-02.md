# DST runtime resumption — started 2 December 2026

Static baseline: **123 IMPLEMENTED / 94 PARTIAL / 134 NOT_IMPLEMENTED / 11 BLOCKED**, 362 official scenarios. This report separates implementation from actual runtime. Historical Quick Wins and pilot results remain preserved in the local matrix. No orders, payments, profile persistence or CronJobs are authorised in this campaign.

## Publication and authentication prerequisite

All twelve checked earlier DST delivery commits are ancestors of the published development branch: `24344554`, `d3145f5`, `0ae7ec0`, `799f8bf`, `961655f`, `294eddf`, `ed0e6f1`, `745806b`, `280bcc5`, `094ebcc`, `42889d9`, `9c146d1`. The scoped auth closeout and passing integral gate were subsequently published as `2a89520`.

No MX/PE EPP login was attempted. Their programme-gate/security blockers remain monitored. During runtime resumption, scheduled maintenance changed the previously healthy Base status: MX/CL FIRST became HUMAN_REQUIRED, CO FIRST failed with SECOND waiting for FIRST, and PE FIRST recovered. Existing market leases were respected; waiting did not count as TC execution. Existing human windows were preserved and the operator was informed. The earlier ten-session snapshot is historical, not evidence that all eight authorised sessions remained healthy throughout this campaign.

## Quick Wins: actual results

| Market | SAM | Result | Evidence / limit |
| --- | --- | --- | --- |
| MX | SAM-24973 | BLOCKED | Executed; raw Playwright failure in authentication before cart assertions. Savings requirement remains intact; discount eligibility was not revalidated. |
| MX | SAM-24989 | BLOCKED | Executed; saved FIRST state positively signed out, persisted-state recovery did not restore it. No interactive renewal from DST. |
| PE | SAM-25082 | PASS | Real checkout reached and native summary prices/promotion contract validated; 92.6 seconds. |
| PE | SAM-25092 | PASS | Real negative address scenario and its associated native field error validated; 62.0 seconds. |
| PE | SAM-25108 | FAIL | Initial mobile bootstrap automation defect corrected; new run reached Cart and Delivery, then failed the unchanged strict Checkout sticky requirement. |
| CO | SAM-24899 | BLOCKED | Executed; saved FIRST state positively signed out after persisted-state recovery. No summary assertion reached. |
| CL | SAM-24793 | BLOCKED / NOT RUN | Current FIRST human handoff prevents meaningful execution; no duplicate auth attempt. |
| CL | SAM-24810 | BLOCKED / NOT RUN | Same current FIRST prerequisite; no contact assertion claimed. |

Raw execution records, screenshots and traces are retained under `test-results/dst/resumption-2026-12-02/quickwins/`. BLOCKED above is a reviewed prerequisite classification; the raw authentication failures remain failures in Playwright rather than being rewritten as PASS or skip.

## DST-only mobile bootstrap correction

The initial SAM-25108 trace contained two HTTP 200 registered `users/current` responses. The shared desktop auth contract nevertheless waited twice for the desktop `My Profile` control, which is hidden at mobile width, and the recovery wrapper reported expiry. The preceding two desktop PE scenarios had passed.

`flows/smb/dstQuickWins.js` now exposes the existing desktop profile/logout menu only during mobile identity bootstrap, in the same mobile context. It restores the original 390×844 viewport in `finally`, including rejected validation. Pixel 5 UA, touch and mobile context remain unchanged. QST auth modules, session-recovery policies and the sticky assertions were not modified.

The one justified targeted rerun reached actual mobile Cart/Checkout. Cart sticky assertions passed. On Delivery, `Continuar con los métodos de pago` was visible, but neither it nor an ancestor had computed `position: sticky/fixed`. The screenshot shows the inline CTA above the Payment section. This remains **FAIL**, not a waived assertion or a claimed resolved Samsung defect. Samsung should confirm/fix the Checkout sticky behaviour required by SAM-25108; the current trace is the reproduction evidence. No payment CTA was clicked.

Evidence: `test-results/dst/resumption-2026-12-02/quickwins/pe/1796266941225/`; the first failed mobile run is retained separately at `.../1796266045790/`.

## Subsequent P1 blocks

| Market / store | SAM | Result | Evidence |
| --- | --- | --- | --- |
| PE / Base Store | SAM-25062 | PASS | Real Cart UI; 52.5 seconds. `test-results/dst/pe/base_store/p1/1796267104287-144392/` |
| PE / Base Store | SAM-25094 | PASS | Real Back to Top; 40.7 seconds. Evidence indexed locally with the other targeted block results. |

Further authorised implemented scenarios remain in progress. Unexecuted scenarios are NOT_VERIFIED; no QST PASS is imported as new DST runtime approval.

## Technical validation

- Integral pre-resumption gate: architecture/audits/scope/steps/discovery PASS; governance 1,990 PASS; executive reporting 4 PASS; MX reporting 39 PASS; zero failures/skips.
- After the DST bootstrap correction: **34 focused regression tests PASS**, including rejected identity, viewport restoration, actual mobile UA/touch, strict non-sticky rejection and reused Phase 2/static-expansion contracts.
- Architecture, official scope and QST business-step gates PASS. The integral gate above predates this narrow DST-only fix; it is not described as a post-fix full business campaign.
- The original five MX WIP files and internal Zephyr exports are excluded from publication.
