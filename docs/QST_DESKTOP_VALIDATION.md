# Desktop checks in PE and CL

The 2026-12-16 Zephyr export, `docs/dst/zephyr-original.csv`, allows a guest in both cases. PE SAM-25079 step 3300687 specifically requires adding a product and filling checkout. CL SAM-24806 step 3300395 asks for desktop validation across pages. Neither step requires submitting payment.

Both cases inspect home, a same-market S2 PDP, cart, guest access, contact, delivery and payment, in that order. Resizing the browser alone does not pass a case. The run must reach all seven checkpoints, verify the native product and forms, and attach a masked screenshot and structured findings for each. The checkout stops before order submission. No PLP filter or arbitrary purchase requirement has been added.

| Expected result | Observable checks |
| --- | --- |
| Working images | Scroll through the page to trigger normal lazy loading. Require loaded natural image dimensions. Reject an empty set of visible images on home, PDP or cart. |
| Undistorted desktop UI | Check the 1440×900 viewport, horizontal page overflow, stretched image aspect ratios under fill and clipped visible text. |
| Copyright | Check each page footer for the Samsung copyright notice and a year. |
| No excessive spaces or unnecessary text | Detect a completely empty viewport between main content sections, unresolved template or translation strings, placeholder text and clipped labels. |

These are objective regression checks. The full-page screenshots provide a review surface for subjective spacing or wording judgments. The tests do not perform pixel comparison against an approved design baseline. Native lazy loading may leave offscreen or hidden assets pending. The image check uses the rendered, visible elements.

## Reproduction

- `npm run sam -- SAM-25079 --headless`
- `npm run sam -- SAM-24806 --headless`

### PE findings

The final S2 run passed in 60.378 seconds. See `test-results/sam/pe/s2/707ae724-7e3c-42b3-8840-946a11eac0bc/results.json`. The reference Flip6 used its native second delivery mode `pe-NORMAL2-0to1KG`. All seven screenshots and seven structured reports were captured. Every screen had a verified copyright and all 105 visible image observations across the journey were healthy. The previous battery image failure did not reproduce. No payment was submitted.

- `test-results/sam/pe/s2/5b6a964a-8d18-4be1-801d-458f1c92f733` reached all seven pages on SM-F741BLBKPEO. The PDP showed a broken image in the battery section. The initial clipping detector also counted non-text element overflow and was corrected to measure rendered glyphs. Use the explicit PE_QST_SKU override to inspect the Flip6 regression.
- The alternate SM-S931BDBMLTP had no delivery option in either Bagua or Miraflores. The checkout explicitly requested a different address in runs `8d82ce57-822a-4e01-b84a-449342c6da8c` and `84a8a5d6-6e07-4f05-ac35-184373f46d71`.
- SM-S931BDBLLTP, the S25 from the supplied S2 checkout, had two matching SKU rows in `bfe6606e-0e11-48fb-a6bd-6278867931c1`. Repeated SKU rows now require native proof of one paid line and free promotion copies with unchanged cart total. The assertion remains strict for unexpected duplicates.
- Run `dff8f2c9-e316-4047-a942-4fc3308cc5ae` proved the repeated S25 rows, then stopped at a split shipment. The native delivery update never arrived after the first group was selected. A later probe `6cafbd3d-44c4-4bd1-b962-44bbe8530e58` showed an empty product gallery and a visible sold-out notice. This variant does not support a full desktop run on that evidence.

### CL findings

- `test-results/sam/cl/s2/9153ec1f-9773-4512-9706-9282987b3f7f` reached payment. The initial clipping detector also counted non-text overflow. Run `22aaa183-345c-4010-8651-f4a1cfffad94` showed a race on the previous immediate home image count. The test now waits for an actual visible image.
- Run `eeebd29a-f9b1-4da4-ae45-46bf97b23896` confirmed the S23 Ultra PDP ended immediately after its specifications without visible copyright. The other six screens passed. Use the explicit CL_QST_SKU override SM-S918BZKILTL to reproduce.
- S24 Ultra SM-S928BZKKLTL reproduced the same failure in `ffeb6338-f80a-4ded-be7d-ba612dbaef21`. All 22 visible PDP images loaded, but the footer lacked the required copyright. Additional read-only PDP checks on SM-A566EZKALTL and SM-S928BZKILTL found a visible footer element with empty text. SAM-24806 remains FAIL pending restoration of the CL staging footer. No known-defect exception was added.
