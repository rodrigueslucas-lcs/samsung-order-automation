# EPP pending-access closeout — 2 December 2026

This is a scoped follow-up to `e1a2e21` and `1d8f548`, not another infrastructure review. No healthy identity was renewed by this investigation. No Account login, programme-code submission, order or payment was started. The existing scheduled keepers retained ownership of their work.

## MX: what failed, and what remains unproven

The recorded normal refresh completed one Samsung Account credential flow and submitted the configured programme code once. It reached the activation-success landing, then canonical `/mx/multistore/pymesmx/pymesmx/` navigation returned to `/mx/multistore/pymesmx/pymesmx/auth/multistore`. The final classification was `VERIFICATION_CODE_GATE`, at `EPP_ACCESS`.

That attempt never reached `INDEPENDENT_VERIFY`: the native programme gate stopped it first. Therefore an independent-verifier timeout cannot explain this particular failure. Activation-success UI alone does not establish a usable registered programme session.

A separate, read-only independent check used the last verified exported EPP state, dated **1 December, 18:03 UTC**. It observed two HTTP 200 `users/current` responses classified **ANONYMOUS**, not a different registered account, and HTTP 200 `checkAccess` with `canAccess: true`. It ended at the same programme authentication route with `SERVER_IDENTITY_NOT_PROVEN` and released its own lease. This proves the saved export is not currently a registered EPP session; it does **not** prove which server identity was present during the later native activation attempt, whose unverified state was deliberately not exported.

| Possible cause | Supported conclusion |
| --- | --- |
| Wrong configured account | No evidence of a different registered identity in the saved-state check. The configured FIRST credential resolves to the same identity in the existing MX/PE credential sources; SECOND is not used. Samsung must confirm that this FIRST is the intended programme member. |
| Entitlement | Unproven for the registered FIRST. Anonymous `canAccess: true` is insufficient to bind membership to that account. |
| Redirect/session establishment | Observed: activation success followed by canonical programme returning to its access gate. The server-side reason for this return is not recorded locally. |
| Verifier failure | The saved-state check received definitive anonymous server payloads, not only a timeout. The native refresh stopped before independent verification. Neither establishes a false-negative verifier defect. |

Request Samsung/India to confirm, through the authorised channel: the exact intended FIRST account and S2 `pymesmx` membership; whether the existing approved programme code is valid for that account; and the activation/SSO callback and Commerce session logs for **2 December, approximately 23:47 UTC (20:47 BRT)**. Ask why canonical programme navigation returns to the code gate after success, and for the approved remediation or replacement test account only if the current account is ineligible. Do not rotate credentials or replay activation speculatively.

## PE: provider security denial

The latest recorded Account attempt stopped immediately after the email step at the official `https://account.samsung.com/iam/blocked` route. The exact automation diagnostic is:

```text
SAMSUNG_ACCOUNT_SECURITY_BLOCKED: Samsung Account denied access. Review the official security page; no credential action was repeated.
```

**This is the automation diagnostic, not a transcription of the provider's on-screen message.** The preserved evidence records the official route and classification, but does not contain the page text, provider error code or tracking ID. The window was subsequently closed by the recorded-denial cleanup. Its exact UI message cannot be reconstructed from those records. Another login was not attempted merely to reproduce it.

The denial occurred before password submission, so it does not demonstrate an incorrect password or a VIP entitlement failure. The current VIP policy is `existing-entitlement`; no approved VIP access code is configured. A code from a different legacy programme was previously rejected and must not be reused as a guessed VIP code.

Recovery using the existing account is **possible only conditionally**, after Samsung confirms/removes the Account security restriction and confirms its S2 `pe_membership_vip` membership. Local evidence cannot guarantee recovery or establish that new credentials are needed. The existing delayed-retry guard records that its automatic recovery opportunity was already used; this investigation did not override it.

Request Samsung/India to review the configured FIRST account's Samsung Account security events for **2 December, approximately 22:10–22:18 UTC (19:10–19:18 BRT)** and the official `/iam/blocked` outcome; provide the provider reason/error/tracking reference from their logs; confirm/unblock the account for authorised S2 QA; and confirm VIP membership. Request an approved alternative account only if the current account cannot be released. Share account identifiers privately, not in this repository. Do not request a new password merely from this refusal.

## Dashboard and subsequent operation

The deployed read-only dashboard was regenerated and compared with the existing reports. Snapshot **3 December, 00:01 UTC / 2 December, 21:01 BRT**:

| Market | Base FIRST | Base SECOND | Operational EPP |
| --- | --- | --- | --- |
| MX | HEALTHY | HEALTHY | BLOCKED — VERIFICATION_CODE_GATE |
| PE | HEALTHY | Not configured | BLOCKED — SAMSUNG_ACCOUNT_SECURITY_BLOCKED |
| CO | HEALTHY | HEALTHY | HEALTHY |
| CL | HEALTHY | Not configured | HEALTHY |

The six Base proofs were from 23:57–23:58 UTC; CO/CL EPP proofs were from 23:55 UTC and were published. The dashboard correctly retained old `lastVerified` timestamps for blocked MX/PE without calling them healthy. Additional configured programmes are not counted among the four operational targets.

The completed EPP cycle at 23:55 UTC reported zero unresolved verifier cleanup. The native EPP inventory found all four dedicated profiles closed. At the subsequent lock sample, both Base Store and EPP market-lease directories were empty. The read-only MX diagnostic also confirmed its own lease release.

A Base cycle had one inconclusive cleanup observation while another verifier controller was active. The subsequent process inventory identified that controller as live and its verifier as journalled; it was preserved. The shared PreQA2 browser was also preserved. An inconclusive cleanup counter is not proof that an orphan remained, nor is closing native windows alone proof of authentication.

## Integral gate

The requested `npm run repo:refactor:gate` completed **PASS**: architecture, removed-boundary audit, PE generation audit, official scope, QST steps and all configured discoveries passed. Governance: **1,990 PASS, zero failures/skips**; executive reporting: **4 PASS**; MX runtime/reporting integrity: **39 PASS**. The gate used static checks, discovery and local governance/reporting fixtures; it did not renew storefront sessions or execute a business campaign. The full command log is retained locally as `.agent/auth-pending-integral-gate.log`.
