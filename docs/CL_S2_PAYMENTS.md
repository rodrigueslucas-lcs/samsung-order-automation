# CL S2 payment validation

The official cases remain in `tests/markets/cl/qst/base-store/official-p1.spec.js`.
Shared execution is in `flows/cl/paymentFlows.js`. S1/S2 remains runtime configuration.
Runtime evidence below covers S2 only; S1 execution has not been validated by this change.

## CL S2 Rewards and direct card rejection (2026-12-18)

SAM-24825 (Payment using Rewards) records a masked checkout alert and a
sanitized submit summary. After a proven 50-point redemption, RT-751761
applies only to a single CL Mercado Pago direct card submit with HTTP 200,
a 601 rejection or the specific payment alert with no business code,
and no confirmed order after history reconciliation. The submission hold
remains in place. Reconcile the attempt before any further payment.

The separate manual Checkout Pro error about a test participant needs
buyer and seller setup verification. It does not establish a direct card
rejection. Timeouts alone, other payment methods, conflicting identity
or amount evidence and multiple failures remain outside this mapping.

## CL S2 transfer and Rewards (2026-12-16)

SAM-24823 now checks the live transfer path. CL #26 skipped it before checkout
based solely on historical RT-751761. The original Khipu order below was
confirmed during a continuation. Neither result proves a current transfer PASS.
The historical Jira mapping remains available for older reports.

Only an authorized staging run with `ALLOW_PAYMENT_SUBMIT=1` can submit an order.
The S2 transfer checks the shared CL/SAM-24823 submission hold before the cart,
creates it exclusively before the single payment click and releases it only
after the correct order number is visible on the Samsung CL confirmation page.
Reconcile any pending attempt before another order. Never resume a transfer
against a live provider or treat a temporary order as confirmation.

CL #26 showed both a total and a redemption limit inside the active Rewards
form. SAM-24825 waits for both amounts before preparing 50 CLP. Preparing the
form never consumes the one-shot redemption authorization or proves an order.

## Earlier validation (2026-11-19)

SAM-24826 passed in a new, uninterrupted S2 execution after fixing the late
registered-cart reminder. That execution submitted once and confirmed new internal
order `CL261119-78894732_261119140451162` on the real Samsung confirmation page.
Its ignored report is `test-results/cl13-confirmation-causal/results.json`.
SAM-24822 also passed separately, creating
`CL261119-78894732_261119141802272`; its report is
`test-results/cl13-card-reconciled/results.json`. The preceding card execution
failed in the MercadoPago SDK without a submit-order request or a new order.
Two read-only history checks reconciled that attempt before the fresh run.
The October observations below remain historical evidence, not current results.

The CL submit API can return HTTP 200/business `601` after creating an order.
The S2 Base Store MercadoPago card flow now captures a pre-submit order-history
baseline and the observed cart. Only after this exact response, it may reconcile
through read-only GETs: exactly one new CL-site order, creation time within the
execution, the same single SKU, quantity and total, and no rejected/cancelled
status. It then requires the exact order route, visible order number and genuine
confirmation message. A response code or a preallocated cart code alone never
proves success. Failed proof remains a failure; payment is never resubmitted.

This reconciliation is scoped to CL S2 Base Store card payments. S1, bank
transfer, Webpay and other markets keep their existing payment contracts.
The shared readback kernel also preserves the existing EPP causal checks.

Jenkins now binds the dedicated `samsung-cl-test-card` file credential and copies
it to `playwright/.auth/cl-test-card.json` on both Windows and Unix. The previous
CL block copied the MX credential to an MX path, leaving the CL loader without
its required fixture. Card data remains ignored and must never be committed.

## Runtime evidence (2026-10-19)

| Case | Evidence and remaining work |
| --- | --- |
| SAM-24822 credit/debit | MercadoPago rejected both official Chile Mastercard and Amex fixtures with HTTP 200, `submitOrderDataWsDto`, business code `601`, `payment generic error`. No Samsung confirmation was observed. Native Webpay is now selected with its own panel's submit button; the final rerun stopped at registered-session validation before checkout. Webpay completion remains unproven. |
| SAM-24823 bank transfer | Native Khipu created order `CL261019-78730384` and opened the genuine Flow sandbox. Resuming that same attempt, confirming the simulator once, and returning to Samsung proved the exact order confirmation. This was a diagnostic continuation, not an uninterrupted official-test PASS. The reusable flow now handles that simulator transition. |
| SAM-24824 interest-free installments | The S2 guest flow compares the displayed checkout total, the single payment and the financed total. A single installment alone is insufficient. |
| SAM-24826 order confirmation | Uses the native bank-transfer confirmation flow. The underlying exact-order return was proven by the continuation above; this official case has not yet passed with the final implementation in one execution. |

Technical artifacts are under ignored `test-results/cl-s2-mastercard`, `cl-s2-amex`,
`cl-s2-transfer-installments`, `cl-s2-transfer-native`,
`cl-s2-transfer-resume-ready`, `cl-s2-webpay-card-ready`, and `cl-s2-webpay-scoped`.
Treat raw traces as sensitive runtime artifacts; do not publish auth or provider tokens.

## Findings to investigate

- **MercadoPago rejection:** both Chile test brands received the same explicit `601` business rejection. Verify merchant test configuration and compatible Chile fixtures before another attempt. The response does not identify the underlying cause, so neither a product defect nor a specific credential/configuration failure is proven.
- **Automation fixed:** while Webpay details loaded, the global pay-button locator could still select MercadoPago's previous button. The trace showed Webpay details followed by a MercadoPago submit returning `301 checksum error`. Submit selection is now scoped to the chosen expansion panel and waits for its enabled button. That old `301` is not evidence of a Webpay backend defect.
- **Installments** require at least two payments and the same total in CLP as the one-payment offer. Only the monthly amount may be rounded to the nearest peso.
- **Session prerequisite:** the last isolated rerun could not render the profile control in a fresh CL S2 context, including persisted-state recovery. Browser login alone does not prove the exported state is usable. Verify/export the correct CL S2 session before final runtime validation.

## Operator configuration

Registered payment paths require `ALLOW_PAYMENT_SUBMIT=1` and a verified registered CL session. SAM-24824 accepts a guest in S2 and requires both payment and order opt-ins.
Orders are normalized to quantity one. Submission is never automatically retried.
Inspect an ambiguous result before running the case again; confirmed bank orders must not be resubmitted.

S2 defaults to direct MercadoPago card entry; S1 defaults to native Webpay.
`CL_QST_CARD_PROVIDER=webpay` or `mercado` selects an explicit provider.
Installment validation uses the direct card form and its actual offered options. For SAM-24824 the ignored Chile AMEX fixture is preferred in S2 when no card override is configured. The payment details must prove a stable sandbox quote. An ambiguous submission leaves the durable hold in place.

PowerShell for a single approved S2 checkout

```powershell
$env:CL_QST_SKU='SM-S918BZKILTL'
$env:CL_TEST_CARD_BRAND='amex'
$env:ALLOW_PAYMENT_SUBMIT='1'
$env:ALLOW_ORDER_SUBMIT='1'
try { npm run sam -- SAM-24824 --env=S2 --headless }
finally { Remove-Item Env:ALLOW_PAYMENT_SUBMIT, Env:ALLOW_ORDER_SUBMIT, Env:CL_QST_SKU, Env:CL_TEST_CARD_BRAND }
```

Direct card fixtures are market-specific. Set `CL_TEST_CARD_BRAND=mastercard` or `amex`.
Provision an ignored `playwright/.auth/cl-test-card.json` with brand objects, each containing
`number`, `holderName`, `expiry`, `cvv`, and `document`; or set the corresponding
`CL_TEST_CARD_NUMBER`, `CL_TEST_CARD_HOLDER`, `CL_TEST_CARD_EXPIRY`,
`CL_TEST_CARD_CVV`, and `CL_TEST_CARD_DOCUMENT` runtime variables.
`CL_TEST_CARD_FILE` overrides the ignored fixture path. Never commit fixture contents.
The loader deliberately does not borrow the MX card credential.

Official fixture reference: [MercadoPago Chile test cards](https://www.mercadopago.cl/developers/es/docs/your-integrations/test/cards).
Jenkins direct-card/installment execution needs these CL-specific runtime inputs;
an existing MX fixture binding does not satisfy that prerequisite.
