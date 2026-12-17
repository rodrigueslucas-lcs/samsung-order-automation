# PE Base Store S2 · SAM-25075

Zephyr step 3300683 requires a registered shopper, adding Trade-in and
checking the delete icon after adding SC+. The current flow uses the existing
PE identity without renewal, checks that the cart is empty, adds a phone,
validates the linked SC+ plan and its delete icon after reload, and completes
Plan Canje once. It checks the device, valuation, summary discount and SC+
remove control together. The test ends in the cart.

| Verification | Result |
|---|---|
| `npm run sam -- SAM-25075 --list` | One official PE owner |
| `npm run sam -- SAM-25075 --headless` on 2026-12-17 | **PASS** on `f6956f8`, PE FIRST, 65.227 s. After the operator identified the existing five Flip6 as disposable QA stock, the operator-approved removal was scoped to one row, quantity five, SKU SM-F741BLBKPEO, PEN 27,495 and the configured QA owner. A single native DELETE returned 200. UI and cart readback agreed that it was empty before the run. The official run verified plan P-RE-NMXPR10C, PEN 389, its delete control, Plan Canje Galaxy S25 256 GB, PEN 1,100 and the corresponding discount. It restored the empty cart. |
| `npm run sam -- SAM-25075 --headless` | **BLOCKED** on 2026-12-16. PE FIRST was authenticated. Its cart already contained five units of SM-F741BLBKPEO. The UI said “Disponible cuando la cantidad es 1”. Order promotions and a delivery address were present. Ownership of the existing entries was unknown, so no change was made. |
| Separate S2 guest diagnostic on 2026-12-17 | The service journey ran with one SM-F741BLBKPEO. The linked SC+ plan P-RE-NMXPR10C cost PEN 389. The cart showed the Galaxy S25 256 GB valuation of PEN 1,100 and the corresponding discount. Both service writes returned 200. Native parent removal returned 200 and the cart UI and readback were empty. This probe does not satisfy the registered precondition. |

The official passing evidence is in `test-results/sam/pe/s2/7820ebf6-aa50-4acd-9265-abe4988eda99/results.json`.
The earlier blocker is in `test-results/sam/pe/s2/068d06f3-53d4-4bf6-af0d-6835fccaa8d2/results.json`
and the read-only diagnosis in `test-results/sam/pe/s2/f02a9464-c6da-4168-bb3e-09564f9acdc2/results.json`.
The initial isolated diagnostic found that deleting the highest-numbered
entry can target a linked service and return HTTP 400. Cleanup now uses
the parent removal dialog only for the controlled phone and optional
matching service in an initially empty cart. A failed cleanup must be
reconciled before another attempt.

Revalidate the official case with an empty PE QA cart, an eligible SKU
and the market lease. A successful guest diagnostic gives no official PASS.
