# Governance

`governance/` is the canonical boundary for official scope, mapping, reuse plans, runtime ledgers and governance integrity tests.

## Authoritative/current contracts

- `official-smb-inventory.json` — current official SMB inventory derived from Samsung regional priority templates;
- `mx-qst-coverage.json` — MX QST implementation mapping;
- `mx-qst-partial-plan.json` — MX gap/partial planning data;
- `pe-qst-reuse-plan.json` — PE reuse/stabilization plan;
- `mx-s1-qst-runtime.json` — reconciled S1 runtime ledger;
- `tests/` — integrity tests for governance/mapping contracts.

## Historical / compatibility data

- `smb-qst.json` — preserved Zephyr campaign traceability, not the current P1 denominator;
- PreQA2 ledgers/work queues — historical campaign/governance evidence unless explicitly reconciled into a current runtime view.

During migration the hidden root `test-mapping/` tree remains byte-identical for callers that have not yet cut over. Do not let the two trees diverge.

Rule: official scope, implementation coverage, current runtime and historical evidence are independently auditable dimensions. Never infer PASS from coverage/history and never overwrite current runtime with historical mapping state.

## Functional acceptance across MX, PE, CO and CL

Use the official steps and expected results without adding acceptance requirements. Operator clarifications recorded on 2026-12-11 apply to the equivalent requirements in every market:

- Rewards: prove the correct points application and an actual order created after checkout submission, through authenticated Orders API, BackOffice or correlated logs. A reference prepared before submission is insufficient. Preserve the before/after evidence, exact product/quantity/total and submission/creation timestamps. UPP HTTP failures and TEMPORARY status are separate occurrences; financial approval, capture or status progression are required only when the official TC explicitly requires them. Preserve raw Playwright failures when a later read-only reconciliation proves the functional result. Never create another order after sufficient proof.
- Samsung Care+ and Trade-in: when the official source permits BC or PDP as alternatives, one proven permitted path is sufficient. Do not require BC, PLP, PreQA2 or WMC after a complete PDP journey. All official expected results still apply, including the product, linked service and expected values in the cart. Cart-only service addition does not establish PDP origin unless Cart is itself a permitted path. Persistence/removal are required only when specified by that TC.
- Review historical evidence before rerunning. Record which permitted path actually passed, the source definition hashes and the verification method. Existing operator-authenticated browser execution is distinct from successful automatic login and from execution of the canonical Playwright spec.

`utils/qstFunctionalAcceptance.cjs` checks the causal Rewards readback and alternative-origin result contracts. Its regressions reject preliminary identifiers, pre-submit orders, incomplete result clauses and arbitrary path substitution.
