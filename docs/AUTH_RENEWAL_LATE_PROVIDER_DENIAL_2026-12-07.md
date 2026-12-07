# S2 renewal and late provider-denial handling — 7 December 2026

## Scoped correction

The existing EPP cycle returned `UNPROVEN / EPP_REFRESH_NOT_PROVEN / SAMSUNG_ACCOUNT` for CO while its owned native page displayed the definitive Samsung Account `/iam/blocked` route. A generic child result must not leave that observed denial looking like a CAPTCHA or ordinary timeout.

The parent now recaptures the owned browser only for that exact inconclusive Account-stage signature. It reuses the existing `closeSecurityBlocked` guard: only a proven native blocked page can classify the result as `BLOCKED / SAMSUNG_ACCOUNT_SECURITY_BLOCKED`. The checkpoint is written before closure, the security retry policy remains in effect, and the normal lease/disconnect cleanup is preserved. Existing typed denials keep their behavior.

Ordinary timeouts, other phases/reasons, live CAPTCHA/MFA, healthy sessions and failed audit writes do not authorize closure or a security classification. No timeouts, credentials, authentication configuration, QST/DST business flow, Jenkins configuration or dashboard layout were changed.

## Verification

- Focused EPP keep-alive, CLI and Account lifecycle: **162 PASS**, zero failures/skips.
- Browser lifecycle, idle cleanup, dashboard-health and EPP bootstrap contracts: **74 PASS**, zero failures/skips.
- `npm run repo:architecture:validate`: PASS.
- The earlier DST publication independently completed the full refactor gate: 2,085 governance, four executive and 39 MX reporting tests. That integral run preceded this narrow auth follow-up; it is not claimed as a rerun of the new auth revision.

Four new regressions cover late native denial and no immediate repeat, absent native proof, unrelated/live-human stages and failure to persist the audit before closing. No provider rejection was deliberately generated to test the change. Natural runtime denial evidence is retained locally; current closure was verified through the existing ownership inventory, not by manually closing Chrome.

## Observed session outcomes

| Store | Market | Slot | Observed outcome |
| --- | --- | --- | --- |
| Base Store | MX | FIRST | RECOVERED, local verified state |
| Base Store | MX | SECOND | Pending operator QR; last refresh FAILED at its deadline; operator requested a 28-minute wait |
| Base Store | PE | FIRST | RECOVERED; bundle READY/published |
| Base Store | CO | FIRST | RECOVERED; bundle READY/published |
| Base Store | CO | SECOND | RECOVERED; bundle READY/published |
| Base Store | CL | FIRST | RECOVERED; bundle READY/published |
| EPP | MX | FIRST | REFRESHED, then KEEP_ALIVE_OK; current bundle published |
| EPP | PE | FIRST | BLOCKED / CORPORATE_ACTIVATION_REQUIRED |
| EPP | CO | FIRST | BLOCKED / SAMSUNG_ACCOUNT_SECURITY_BLOCKED on subsequent owned verification |
| EPP | CL | FIRST | REFRESHED, then KEEP_ALIVE_OK; current bundle published |

Seven identities are currently proven usable; three remain pending/blocked. This is not a ten-session success claim. The Base Store MX bundle was correctly SKIPPED because SECOND is not proven; its valid FIRST state must not disguise that incomplete bundle.

The ownership inventory was known and found all completed FIRST/CO SECOND/EPP dedicated profiles closed. Only MX Base Store SECOND remained open. A read-only inspection confirmed its native `/iam/sign-in/credentials/qr-code` page, with no terminal login error. That real human handoff was preserved. Personal browsers and unrelated executions were untouched.

MX SECOND was not retried ahead of the operator's requested interval. PE needs approved corporate programme activation; CO needs the official Samsung Account restriction resolved before another login hypothesis. No repeated CAPTCHA can substitute for those prerequisites.

## Local evidence and publication boundaries

Local-only evidence: `.agent/auth-renew-20261207-base.log`, `auth-renew-20261207-*-tests.log`, `auth-renew-20261207-native-inventory.json`, native denial observation and the maintained regional keep-alive summaries. No cookies, credentials, tokens, session bundles or private exports are published.

The DST work remains published in `5c66653`, `9b2c9d4` and `bca68e3998b881b82254866ee0e47795668b32c2`: 152 complete static cases; 37 PASS, nine FAIL, 19 BLOCKED, 297 NOT_VERIFIED. This auth follow-up creates no new business PASS and preserves the original five MX WIP files.
