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
