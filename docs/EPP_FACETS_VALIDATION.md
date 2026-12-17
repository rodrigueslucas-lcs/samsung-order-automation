# EPP facet evidence on 2026-12-16

The original Zephyr export in `docs/dst/zephyr-original.csv` requires applying an available facet on a product listing in the EPP store and proving that the products change accordingly. A Base Store search, a PDP variant and an authenticated landing page each leave the expected result unproven.

| SAM | Zephyr step | S2 programme | Homepage links / approved categories | PDP links / approved categories | Outcome |
| --- | --- | --- | --- | --- | --- |
| SAM-25020 | 3300614 | MX pymesmx | 11 / 0 | 10 / 0 | BLOCKED |
| SAM-24929 | 3300523 | CO co_epp_agre | 5 / 0 | 9 / 0 | BLOCKED |

The two real one-worker runs proved account identity and programme entitlement on S2. Link counts are from the two inventories attached at the time of inspection. In CO the subsequent page snapshot also showed finder.smartphones, finder.tvs, finder.washers-and-dryers and finder.monitors on www.samsung.com. Production links were never followed or rewritten. No approved PreQA EPP session was established. No carts or payments were initiated.

| Run | Local results directory |
| --- | --- |
| `npm run sam -- SAM-25020 --headless` | `test-results/epp/mx/s2/2026-12-17T01-55-52-638Z-89952` |
| `npm run sam -- SAM-24929 --headless` | `test-results/epp/co/s2/2026-12-17T01-58-07-459Z-86424` |

Each results.json contains EPP independent login proof and two EPP catalogue link inventories. The epp-no-programme-listing attachment shows the rendered storefront. Playwright returned exit 1 for the explicit BLOCKED error on both runs. Neither case is a functional PASS.

Revalidate by supplying the approved same-programme staging PLP in `MX_EPP_QST_PLP_URL` or `CO_EPP_QST_PLP_URL`, or when a native staging category appears in the EPP homepage or PDP. If a PreQA-only page is required, first establish the programme-specific URL and EPP identity there. Rerun the corresponding command and verify an actual changed result set after the facet click.
