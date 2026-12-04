# PreQA2 runtime parity — 4 December 2026

## Verified access and corrected diagnosis

The operator's `preqa2:health` result contradicted the auxiliary SAM-24969 preflight. A new read-only comparison in the existing CDP context proved HTTP 200 without a WMC gate for MX, PE, CO and CL home routes, plus the MX smartphone PLP. No login or session renewal was required. The earlier preflight result must not be used as evidence that these current sessions are invalid.

The auxiliary diagnostic has been removed from the local targeted reexecution driver. The official DST SAM-24969 spec was executed directly with its existing market lease, current shared CDP context, finance guards and trace. Its raw result is **FAIL**, before PreQA product selection: the S2 cart rendered a blank main region and its Quantity/empty-cart readiness timed out. Artifact: `test-results/dst/mx/base_store/p1/1796356262276-45784/`. The earlier A06 selector FAIL and Fold6 FAIL remain preserved independently.

## Separate S2 dependency

The trace records CORS errors for S2 configuration, profile and cart requests. Independent read-only GETs of the configured S2 SMB API `currentConfig` endpoint, with the storefront Origin/Referer, returned **HTTP 503**, HTML maintenance content and no Access-Control-Allow-Origin header for **all four markets**. This explains why the cart cannot initialise; it does not indicate a failed WMC login. No CORS bypass, header injection into responses, authentication retry or timeout increase was introduced.

SAM-24969 is therefore reviewed as **BLOCKED by the S2 Commerce API maintenance prerequisite** while retaining the original raw Playwright FAIL. Native colour, memory, price, exact-SKU Add response, quantity +1 and reload persistence remain mandatory. No Add mutation, payment or order was submitted in this failed run.

## Health correction

Previously, `preqa2:health` checked only the existing lane name and current tab URL. It now opens its own temporary page, performs a fresh GET of the requested market home and requires HTTP 200, an approved market route, a nonempty document and no WMC/maintenance gate. It closes only that temporary page in `finally`, keeps the operator's four lane pages intact, and never attempts authentication. A failure in one probe does not prevent collecting the other markets' results. Output explicitly distinguishes PreQA2 navigation health from S2 cart/API health.

Live validation of the updated command returned **4/4 PASS, fresh GET 200** in MX, PE, CO and CL. This is access evidence, not a PASS for four business TCs.

## Targeted business validation

The active explicit PreQA2 business consumers are MX GNB SAM-24964, MX facets SAM-24968, MX BC Add SAM-24969 and CO facets SAM-24879/BC Add SAM-24880. The Add consumers reuse `flows/smb/preQaBcCart.js`; the native navigation/facet cases already open owned pages in the existing CDP context. There is no need to replace their sessions or duplicate their journeys. No existing PE/CL QST business spec was silently reclassified as a PreQA2 case.

The tests ran sequentially after normal market-lease availability, without interrupting the keep-alive or forcing locks. No payment, order, CronJob, full market campaign or authentication recovery was executed.

| Suite | Market | Case | Result | Evidence |
| --- | --- | --- | --- | --- |
| QST | MX | SAM-24964 GNB | PASS | `test-results/preqa-targeted/1796356977813-mx/results.json` |
| QST | MX | SAM-24968 facets | PASS | same MX artifact; two tests passed in 1.5 minutes |
| QST | CO | SAM-24879 facets | PASS | `test-results/preqa-targeted/1796357072048-co/results.json`; 18.1 seconds |
| DST | MX | SAM-24969 BC Add | raw FAIL / reviewed BLOCKED | `test-results/dst/mx/base_store/p1/1796356262276-45784/`; S2 maintenance before Add |
| QST | CO | SAM-24880 BC Add | NOT_RUN | Same shared S2 cart dependency; no unchanged maintenance retry |

QST navigation PASS is not imported as a DST PASS. PE/CL fresh-access checks are not counted as official business TC executions. The local coverage matrix changes only the current SAM-24969 blocker; historical failures and other SAM rows remain intact.

## Technical validation and publication boundaries

**35 PASS / 0 FAIL / 0 SKIP**:

```text
node --test --test-concurrency=1 governance/tests/preqa2MarketLanes.test.cjs governance/tests/preqa2Config.test.cjs governance/tests/preqa2Browser.test.cjs governance/tests/preqa2RuntimeGuard.test.cjs governance/tests/preqa2WmcControls.test.cjs governance/tests/preQaBcCart.test.cjs
```

The regression rejects stale-lane false positives, fresh WMC gates, wrong markets, blank/maintenance documents and failed navigation, while proving owned-page cleanup. PreQA2 gate, repository architecture, official scope, QST business-step gates and syntax checks passed. The original five MX WIP files, credentials, authentication, keep-alive and official exports are unchanged/excluded from publication.

After S2 Commerce maintenance ends, validate the remaining causal DST Add with the existing authorised WMC context:

```bash
DST_ENVIRONMENT=S2 BROWSER_MODE=headed npm run dst:mx -- --store BASE_STORE --priority P1 --ids SAM-24969
```

Do not renew WMC because of this API 503 signature, import a historic Add PASS, suppress the cart assertion or repeat Add after an ambiguous submission.
