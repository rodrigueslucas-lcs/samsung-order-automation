# PE S2 · SAM-25076

Zephyr step 3300684 calls for a registered user to add Trade-up to an
eligible product in the cart. The old flow opened Plan Canje on a Flip6
and closed the dialog. Native PE S2 service metadata distinguishes these
offers.

| SKU | Service in the PE S2 cart |
|---|---|
| SM-F741BLBKPEO | Trade-in and Samsung Care+ |
| RB45DG6300B1PE | Samsung Care+ only |
| QN65QN800DGXPE | Trade-up offered, but the quoted discount did not persist |
| UN65DU8200GXPE | Trade-up applied and persisted with a PEN 50 discount |

Use `npm run sam -- SAM-25076 --env=S2 --headless`. PE FIRST must be valid and the
cart must be empty. The default S2 fixture selects UN65DU8200GXPE. Explicit SKU and
PDP overrides remain in force. The browser must observe category
`tradeup`, select Samsung OLED TVs and supply the synthetic QA serial to
the staging simulator. This verifies cart behavior only. It establishes
neither physical device eligibility nor reimbursement.

The test attempts to apply the service once. It requires one persisted
Trade-up linked to the same TV, the exact quoted reduction in PEN,
and a visible device with an enabled removal control. Cleanup removes
only the controlled TV and checks the DELETE response, UI and cart data.
No checkout or order is involved.

## Evidence on 17 December 2026

Earlier registered S2 run
`1f816e4f-4fb3-4dcb-acbd-d8f198f7f090` obtained a PEN 150 quote and
an HTTP 200 assessment. The persisted service and discount check failed
with `PE_ECOCANJE_LINKED_DISCOUNT_UNPROVEN`. The response alone cannot prove
application of the service. Later the dialog wrapper intercepted brand
selection in `3517f0d2-06c9-44a4-a8dd-95d75784961a`. A separate authorized
cleanup verified the single test TV, one successful deletion and the
empty UI and cart response. The subsequent attempt
`b00fc994-4a34-441f-867b-790aa25fdb2d` found FIRST signed out before
cart setup. Run evidence is under `test-results/sam/pe/s2/<run>/results.json`.

Registered run `e84cf76e-9bce-423f-a665-6ff2f1b0ca8c` on QN65QN800DGXPE
linked the service with no discount despite quoting PEN 150. On
UN65DU8200GXPE the wrapper intercepted the brand click in
`a284c5f0-8cb7-4379-92c3-6a09a27bd364`. Focus the enabled brand selector
after loading, press Enter, and verify its expanded state before selecting Samsung.

**PASS** on UN65DU8200GXPE at 11:37 UTC in
`test-results/sam/pe/s2/856db9b2-531f-4b75-a42d-2ab8129d0bfb/results.json`.
The first cart read still showed PEN 2,799. After reload, both selected and
external services identified one T-TRADEUP-VARIANT on entry 0. The quoted
PEN 50 reduced the total to PEN 2,749. The device and removal control
were visible. The registered test cleaned up the TV and verified an empty cart.
The run used PE_QST_SKU=UN65DU8200GXPE, now the S2 default for this case.
