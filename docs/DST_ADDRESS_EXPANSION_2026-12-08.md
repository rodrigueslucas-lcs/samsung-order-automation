# DST address expansion — 2026-12-08

Baseline `a3d93f2`: 156/362 implemented; 43 PASS, 13 FAIL, 20 BLOCKED, 286 NOT_VERIFIED. Internal Zephyr exports/matrix remain local.

## Block 1 — selected addresses and Payment/Edit round trips

11 additional static implementations: MX SAM-24992, SAM-25000, SAM-25036, SAM-25043; PE SAM-25093, SAM-25136; CO SAM-24910, SAM-24944, SAM-24951; CL SAM-24819, SAM-24862. Current static coverage 167/362 (46.13%). Seven PARTIAL and four NOT_IMPLEMENTED converted; no execution status is promoted by implementation/discovery.

The shared flow selects an actual saved native address, uniquely matches its own authenticated address list, reaches Payment and checks both the persisted destination ID/street and collapsed Delivery summary. Switch cases then use the native Delivery Edit, require the old destination to remain intact before editing, fill the existing approved new-address fixture, reach Payment again, and prove that the new destination differs and persisted correctly. An identical fixture is an explicit data prerequisite, never an invented replacement.

Readback replays only native GET requests witnessed in the same browser and exact market/programme API namespace. Redirects, cross-market requests, ambiguous records, pickup substitution, stale destination and optimistic-only changes fail. Raw customer DTOs/headers are not attached or logged. PE/CO/CL native component hierarchy and scoped endpoints were checked against existing traces. QST adapters and auth/session architecture remain unchanged.

The first actual CO EPP SAM-24944 attempt exposed valid one-line native address records. The incorrect mandatory line-2 prerequisite was corrected while keeping unique identity/street proof. Original FAIL remains at `test-results/dst/co/epp/p2/1796749690740-39792`; targeted revalidation is separate and no runtime PASS is claimed here.

Validation: focused address/native DOM/preorder-policy tests; all 11 targeted cases discovered in canonical specs; registry contracts 13 PASS; architecture validation PASS. A full integral gate is reserved for consolidation of the larger implementation blocks. No payment/order/CronJob/profile write occurred.

New components: `utils/dstAddressContracts.cjs`, `flows/smb/dstAddressJourney.js`; dispatcher, reviewed registry, focused regression tests, and eight canonical market/store transition specs. Three existing saved-address cases reuse their existing canonical specs.

Future validation uses `DST_ENVIRONMENT=S2 BROWSER_MODE=headed npm run dst:<market> -- --store BASE_STORE|EPP --priority P1|P2 --ids <official IDs>`. Priority comes from each reviewed detailed export; source priority drift is preserved. Missing saved data, entitlement or a distinct approved destination blocks runtime without changing implementation counts.

## Tracking clarification after operator alignment

The earlier mixed P1+P2 count above is retained as historical context only. Expansion indicators now exclusively cover the 218 official P2 SAMs; see `DST_P2_ADDRESS_EXPANSION_2026-12-08.md`. No QST/P1 audit or QST source change was initiated.
