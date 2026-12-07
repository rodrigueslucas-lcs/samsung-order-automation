# DST accelerated expansion — 7 December 2026

Baseline: `ab4ce9f` / `f7ab9fe`, engineering reference `DST_EVOLUTION_2026-12-04.md`. The 362-row local matrix starts at **125 IMPLEMENTED (34.53%)**, 30 PASS / 9 FAIL / 19 BLOCKED / 304 NOT_VERIFIED. The five original MX WIP files and all historical runtime evidence remain separate and preserved.

## Selection and nonfinancial cart block

The 237 remaining rows were grouped from the maintained matrix, rather than re-auditing already implemented SAMs. Nonfinancial cart contracts and the existing partial checkout-address flows provide the first reuse opportunities. Order creation/payment, Cron processing, cancellation/returns and account-login cases retain their official dependencies; they are not executed or reduced to read-only assertions.

This first functional block implements **19 complete cart cases**: 13 VAT/voucher/BOGO cases and six increase/decrease/native-deletion cases. Static total is **144/362 (39.78%)** after technical validation. It is not runtime homologation.

- VAT compares the rendered tax row in Order Summary to its native monetary value and country currency. Missing tax rows fail.
- Voucher requires an approved valid code, visible success, persisted applied-voucher proof, then an intentionally invalid code, its business error and unchanged accepted backend price/discount/vouchers. No valid code is invented. Required local configuration: `DST_<MARKET>_VALID_VOUCHER`.
- BOGO requires one paid configured source, proportional native giveaway entries at zero price, correct total/currency, all corresponding rendered SKU rows, meaningful public BOGO message and source Delete control wherever the official case requests it. A free duplicate of the paid SKU cannot pass from a single rendered paid row. The existing PE validator keeps its original PEN API/behavior; a shared currency-aware core supports the other countries.
- Quantity proves native increase and decrease in UI and fresh cart GETs, then one native removal confirmation, its exact DELETE acknowledgement and an empty backend/UI. No API deletion or submission retry. PE Base Store additionally requires both success banners from its export. Mixed carts and insufficient quantity capacity fail before unsafe mutation.
- The guest cart path is enabled only for four explicitly reviewed MX/PE cases whose exports allow guest users. It reuses the existing empty-state/native-anonymous-identity guard and existing Add flows. Registered sessions are not read or renewed. EPP identities remain isolated; only reviewed BOGO cases preserve gift rows instead of applying normal single-row quantity normalization.

Complete cases in this block:

| Market / store / priority | SAMs |
| --- | --- |
| CL / BASE_STORE / P1 | SAM-24797 |
| CL / BASE_STORE / P2 | SAM-24796, SAM-24792 |
| CL / EPP / P2 | SAM-24844, SAM-24842 |
| CO / BASE_STORE / P1 | SAM-24883 |
| CO / BASE_STORE / P2 | SAM-24887, SAM-24888 |
| CO / EPP / P2 | SAM-24934, SAM-24932 |
| MX / BASE_STORE / P2 | SAM-24976, SAM-24977 |
| MX / EPP / P2 | SAM-25025 |
| PE / BASE_STORE / P2 | SAM-25078, SAM-25067, SAM-25063 |
| PE / EPP / P2 | SAM-25123, SAM-25117, SAM-25115 |

PARTIAL → IMPLEMENTED: SAM-25067, SAM-24797, SAM-25063, SAM-24883, SAM-25115.

NOT_IMPLEMENTED → IMPLEMENTED: SAM-25078, SAM-25123, SAM-24976, SAM-24887, SAM-24796, SAM-24977, SAM-25025, SAM-25117, SAM-24888, SAM-24934, SAM-24844, SAM-24792, SAM-24932, SAM-24842.

## Feed work remains partial

SAM-24961, SAM-25054, SAM-24872 and SAM-24783 now have canonical targeted specs, an explicit-approved-staging-endpoint-only GET and native XML validation of all product image links/descriptions. Redirects, Production/cross-market/credential URLs, malformed XML and external entity declarations are rejected; parser-only browser contexts are empty and owned, and image URLs are never fetched.

The XML protocol comes from [Google Merchant Center RSS documentation](https://support.google.com/merchants/answer/14987622?hl=en). It is not evidence of Samsung's current endpoint or response format. Those four cases remain **PARTIAL / NOT_VERIFIED**, excluded from complete-coverage gains, pending the official staging `googleShoppingFeed` URL and actual response protocol. There is no guessed endpoint or Production fallback.

## Technical verification for the cart block

- Positive/negative cart/guest/legacy-PE/feed/static-registry focused group: **37 PASS**.
- Native quantity/promotion/legacy-PE group after actual CO dialog evidence: **25 PASS**, followed by the final quantity-specific **10 PASS** including both observed MX/CO templates. Counts overlap; they are not summed into business execution totals.
- Actual Playwright discovery: all **17** promotion/feed specs plus **six** quantity cases; partial feed discovery is not implementation approval.
- Architecture, official 362-row scope and QST business-step gates: PASS. QST defaults and the original five MX WIP hashes remain unchanged. Full storefront QST campaigns were not executed.

## Runtime evidence

Fresh public read-only S2 API requests returned HTTP 200 without SAP maintenance in MX/PE/CO/CL. This does not prove all identities healthy. Existing keep-alive and leases were used, not removed or refactored.

- SAM-25078 PE Base Store: actual guest execution reached the intended cart with backend tax data, but the visible summary has Subtotal/Savings/Total and no VAT/IGV/IVA/tax row. **FAIL**, `test-results/dst/pe/base_store/p2/1796662503873-60424/results.json`. The assertion is unchanged; no application bug ID is invented.
- SAM-24946 CO EPP: the requested retry ran after acquiring both leases. It failed earlier at rendered Checkout proof, before the corrected address-mode helper (`1796661956145-73792`). Original and new failures remain recorded; no repeated identical retry.
- SAM-24932 CO EPP: first new quantity run proved +/− and persistence, then exposed a native-template difference: CO shows “¿Eliminar producto del carrito?” and “Sí, eliminar”. The previous MX adapter did not match. Trace `1796662895042-86588` proves **zero DELETE requests** in that attempt. Both exact observed variants now have a native DOM regression; the targeted rerun uses new evidence and is recorded below when complete.

Approved BOGO fixtures, valid voucher codes, healthy identities and current stock remain runtime dependencies; their absence is not hidden by skips. No order, payment or CronJob is submitted.

## Next coherent block

Complete the reviewed CL new Shipping/Billing and distinct-address partials with existing QST fixtures/controls, then the cross-market invalid-field contracts. Feed endpoints remain an external source gap and are excluded from the 150-case target. Publish each validated block to origin only; official exports, local matrix and runtime/session artifacts remain excluded.


### Commercial cart body capture

The second CO quantity attempt (`1796663426411-47412`) exposed Chromium's exact `Network.getResponseBody: No resource with given identifier found` failure while capturing a successful native cart GET. The commercial observer now reads that same observed GET once through its own context API client, only for this debugger-eviction signature after HTTP 200. It preserves market/programme routing and suppresses redirects. HTTP failures, malformed JSON, any mutation and existing non-commercial observers do not use this handling. Returned evidence remains a commercial-only projection, never the raw customer/cart payload. Regression tests verify those boundaries; raw failed runs are preserved and no runtime PASS is inferred from this correction.
