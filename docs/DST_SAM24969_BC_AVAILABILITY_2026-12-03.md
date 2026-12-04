# SAM-24969 MX S2 — BC buying-page availability

> Historical Fold6 diagnosis. The operator subsequently approved the existing QST A06 fixture for DST; see `DST_SAM24969_A06_FIXTURE_2026-12-03.md` for the active implementation and validation status.

## Reviewed result

**BLOCKED: the configured BC Galaxy Z Fold6 buying page was unavailable (HTTP 404).** The original Playwright **FAIL remains unchanged**, including its timeout at `flows/mx/bcAddToCart.js:193`. This is a prerequisite classification, not a skip, PASS, stock-out diagnosis or timeout waiver.

Original run: `test-results/dst/mx/base_store/p1/1796333931268-49052/`, started **3 December 2026, 18:38:52 BRT / 21:38:52 UTC**. Its real-context trace/network ZIP passed CRC verification. Original `results.json` and trace SHA-256 were compared before/after this investigation and remained identical. No E2E rerun or cart Add was performed by this investigation.

## Original trace: actual URL chain

| Native navigation | HTTP | Redirect |
| --- | --- | --- |
| `/mx/smartphones/galaxy-z/galaxy-z-fold6-crafted-black-512gb-sm-f956bakmltm/` | **200** | None recorded |
| `/mx/smartphones/galaxy-z-fold6/buy/` | **404** | None recorded |

Both paths use the authorised `p6-pre-qa2.samsung.com` host. The native catalogue/product-details path was available and the product linked to the unavailable generic buying tool. The page displayed “La página que buscas no está disponible o no existe”. This supports an unavailable/broken published buying-page link; it does **not** prove that the Fold6 SKU was removed from the catalogue or is out of stock.

The failure preceded the native variant/price/colour validation and the BC Add step. The trace contains **zero POST requests to cart entries**. Increasing the product-title timeout or changing its selector would not make a 404 buying page eligible.

## Configuration and official scope

The current DST spec imports `flows/mx/bcAddToCart.js`, whose constants select:

- SKU **SM-F956BAKMLTM**;
- display name **Galaxy Z Fold6**;
- BC PLP `/mx/smartphones/all-smartphones/`;
- buying path `/mx/smartphones/galaxy-z-fold6/buy/`;
- existing PreQA2 CDP from `PREQA2_CDP_URL`, default port 9223.

This flow follows the native Fold6 details/buy link and then expects the product title. Its URL/SKU are fixed in that adapter; it does not automatically inherit a different QST fixture. No URL, SKU, selector, timeout, QST code, authentication configuration or keep-alive was modified.

The detailed official SAM-24969 export permits **any product selected from the PLP**, with variant selection and explicit **Add button, price and colour** requirements; expected result is successful Add. It does not mandate Fold6 or its SKU. Another product is therefore permissible in principle, provided those exact requirements and cart persistence are proven. A catalogue card, HTTP 200, QST PASS or Add button alone cannot homologate DST.

## Existing candidate, not an arbitrary replacement

**Galaxy A06, SM-A065MLBALTM** is already used by the repository's QST SAM-24969 spec through `addProductFromPreQaBc` with its explicit classic buying-tool option. Its previously observed native buying URL is:

`https://p6-pre-qa2.samsung.com/mx/smartphones/galaxy-a/galaxy-a06-light-blue-64gb-sm-a065mlbaltm/buy/`

Historical read-only evidence from **27 November 2026** recorded HTTP 200, selected **Azul Claro**, **64 GB**, price **2599**, and matching Add actions with `canaddtocart=true`. These are historical observations, **not a claim of current availability or unchanged price**.

The reusable `utils/mxClassicBcPdp.cjs` already proves native classic colour/storage labels, matching positive price and exact-SKU Add, with a native Trade-in opt-out when present. However, the DST Fold6 attribute hook currently expects the other buying-tool markup (`device-rdo`, `basic-color`, `.device-price-info`). Replacing only a constant would not safely reconcile the DST price/colour requirement. A future explicit adapter/mass change must preserve the official assertions and prove the causal Add/persist result; no such substitution or Add was made here.

## Current availability probe: separate later prerequisite

Read-only checks were made through the already-open port-9223 WMC context. The four named MX/PE/CO/CL lanes remained open on their market routes. Only an investigation-owned temporary page was created/closed; existing lanes were not navigated or closed. Non-read requests on that temporary page were blocked.

At **3 December 2026, 21:28:34 BRT / 4 December 00:28:34 UTC**, fresh GET requests using that context, with redirect following disabled, returned:

| Resource | HTTP | Location |
| --- | --- | --- |
| `/mx/` | **302** | `/apps/samsung/login/content/login.html` |
| Fold6 configured buying path | **302** | Same WMC gate |
| Existing A06 candidate buying path | **302** | Same WMC gate |

A separate document navigation to the PLP also reached the WMC gate. Therefore current content/product-control availability could not be revalidated without another accepted access prerequisite. Open lane URLs do not, by themselves, prove acceptance of a new request. This later 302 is **not substituted as the cause of the original 404**, and no claim is made that all four sessions expired. No credential, CAPTCHA/MFA, SSO recovery or authentication renewal was attempted.

## Next evidence required

1. Samsung should restore/publish the Fold6 buying page referenced by its native product-details link, or supply an approved current BC buying link/mass supporting native variant, positive price, readable colour and Add.
2. A06 is a justified existing candidate, but its **current** BC visibility/controls must first be proven through accepted authorised access. Do not infer current readiness from the historical QST fixture.
3. If switching adapters, explicitly reconcile classic native colour/price checks with the DST export; preserve QST and the historical Fold6 failure. Then execute only SAM-24969 with causal SKU quantity increment/persistence, under the appropriate authorisation. No payment/order is required.

## Validation and preservation

- Parsed the exact run JSON and real trace network; confirmed 200 details → 404 buy, no recorded redirects and zero Add POSTs.
- Validated trace ZIP CRC and unchanged original-result/trace hashes.
- Compared official detailed requirements against the selected product and existing QST/classic components.
- Used read-only current GET probes; preserved all existing market lanes and disconnected only the investigation's CDP client.
- Updated **only the local SAM-24969 coverage row** to reviewed BLOCKED, preserving static status and historical/raw FAIL evidence. Other rows were checked unchanged. Internal exports/CSV, sessions and runtime artifacts are excluded from publication.
- No source behaviour changed, so no selectors/timeouts/unit tests were rewritten and no E2E suite was run. The original five MX WIP files remain preserved.
