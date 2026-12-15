# MX S2 PayPal — SAM-25004

Functional result: **PASS**. Order **MX261214-79068806**, Flip6
`SM-F741BAKJLTM`, quantity 1, Samsung total **24,999.00 MXN**.
The approved sandbox buyer selected the native single-payment offer:
**22,499.10 MXN**, with **2,499.90 MXN** PayPal savings.

The provider approval occurred at 2026-12-15 03:13:08 UTC. Samsung then
returned to the matching order-confirmation page. A separate read-only
Playwright reconciliation passed: native confirmation text and Order ID,
plus the same-session order GET (HTTP 200, matching product/quantity/total).
The returned state was `WAITING_FOR_SEND_FINANCIAL`; financial settlement
and subsequent BackOffice progression were not acceptance prerequisites.

The order model's creation timestamp predates buyer approval. That timestamp
or the preliminary ID alone was **not** treated as PASS. Acceptance uses the
post-approval Samsung receipt and the order readback together.

## Evidence and honest execution classification

- `test-results/qst-priority/mx-paypal-functional-reconciliation.json`
- Its referenced `paypal-existing-confirmation.png`.
- Original observer failure: `test-results/qst-priority/mx-paypal-complete-1797304022633/`.
- Read-only reconciliation: `test-results/qst-priority/mx-paypal-reconciliation-1797304471820/`.

The purchase was assisted through the owned test worker while observing
native sandbox controls. Its original local observer timed out because it
started the receipt wait before assisted selection/approval completed.
That raw FAIL is preserved separately from the reconciled functional PASS.
The newly consolidated canonical spec was discovered, **not purchased again**.
No full autonomous canonical PASS or formal Zephyr homologation is claimed.

## Consolidated automation

The market-owned PayPal spec replaces the former availability-only owner;
Cash remains in its existing spec. The flow reuses guest checkout, native
payment accordions and Samsung confirmation validation. It chooses the
offered Standard delivery instead of assuming Scheduled requires the
appliance-specific One Stop Service. SDK frames are identified by their
actual sandbox URL; an initially blank popup is awaited before origin checks.

Sandbox login uses an ignored operator-approved fixture, with tracing off.
Parent-domain PayPal cookies are retained for reuse without importing a
Samsung cart/account. The native single-payment quote is reconciled against
the merchant total; a durable journal prevents resubmission of the completed
or unresolved attempt. Credentials, provider URLs/tokens and state remain local.

QST implementation: **98 → 99 / 143**. Functional results: **35 → 36 PASS**,
3 FAIL, 1 BLOCKED, 103 NOT_RUN. DST P2 stays **83 / 218**.

## Validation and future execution

Seven PayPal regression tests; focused QST inventory/scope tests; official
scope and business-step gates; architecture/mirror validation; targeted
discovery/imports. No other payment PASS was reexecuted.

```bash
MX_QST_ENVIRONMENT=S2 MX_QST_TARGET_IDS=SAM-25004 MX_QST_HEADLESS=0 ALLOW_PAYMENT_SUBMIT=1 npm run qst:mx:base-store
```

This intentionally refuses another purchase while the confirmed attempt
journal exists. Any future purchase needs explicit reconciliation and a
separately authorized attempt; do not delete the guard as a routine retry.
