# Base Store mobile UI validation

The four official DST P2 exports ask to check the UI on all pages and expect correct rendering in mobile view. The executable guest journey covers Home, PDP, Cart, guest identification, Contact, Delivery and Payment in that order. It uses a new touch-enabled Chromium context at 390 × 844, with an empty storage state and native guest identity verification. Payment submission, account login and profile address writes are prohibited.

| Market | Run against the configured staging store |
| --- | --- |
| CL | `npm run sam -- SAM-24834 --headless` |
| CO | `npm run sam -- SAM-24924 --headless` |
| MX | `npm run sam -- SAM-25015 --headless` |
| PE | `npm run sam -- SAM-25107 --headless` |

The Base Store test goes from storefront Home to its configured native PDP. The export specifies neither a PLP validation nor a purchase. Use an available, shippable SKU. A stock notification cannot substitute for the purchase control. Explicit operator product overrides take precedence.

Every stage records a masked full-page screenshot and layout measurements as paired `mobile-<stage>-screen` and `mobile-<stage>` Playwright attachments. The checks cover touch capability, viewport size, document overflow, rendered images, clipped labels, untranslated placeholders and large empty gaps. The journey reports visual findings together after the last stage. A missing stage or a finding fails the test. No pixel-perfect design comparison is claimed.

Inspect `test-results/dst/<market>/base_store/p2/<run>/results.json` for the original evidence. Preserve earlier findings when switching product fixtures. A successful second run on a different SKU does not establish that the first product was corrected.
