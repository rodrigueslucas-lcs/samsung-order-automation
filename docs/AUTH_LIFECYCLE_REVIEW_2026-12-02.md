# Authentication lifecycle review — Base Store and EPP

Scope: S2, four markets, six Base Store identities and four operational EPP programmes. This review changes authentication infrastructure only. No orders, payments, QST/DST campaigns or corporate Git operations were executed.

## Why earlier fixes did not cover the whole lifecycle

| Earlier change | Remaining gap addressed here |
| --- | --- |
| `bd0e12a`: close idle ended refresh windows | Idle/home-page cleanup did not cover all ended registration/bootstrap routes. |
| `6de3ff9` / `903f3fb`: close recorded programme denials | Provider-reason allowlists could leave an unclassified ended attempt open, and an old handoff could be interpreted as a new human gate. |
| `143daeb`: EPP closure independent of publication | Base Store still coupled closure to package/publication success. |
| `31992b0`: own the EPP verifier launcher | Base Store verifiers still used a Browser handle without the same owned-launcher cleanup contract. |
| Retained-browser fingerprint checks | A replaced browser could clear an old pending-close checkpoint without proving closure. |

The remaining failures were infrastructure contract gaps, rather than evidence that every auth failure had the same environmental cause.

## Lifecycle and ownership rules

- A positive session check is required before export/package/publication. Healthy sessions are reused.
- A human handoff and an ended attempt are distinct persisted states. Active Account/CAPTCHA/MFA/QR windows survive cleanup. An ended attempt can close only exact staging authentication routes in its dedicated profile.
- Verified native browsers close independently of packaging or Jenkins publication. Publication acknowledgement remains retryable after failure.
- Browser closure and CDP disconnection are bounded separately. Exceptions during disposal cannot bypass lease release.
- A newer Account gate, foreign origin, another environment/programme or business page prevents closure using an earlier proof.
- Windows fallback termination requires the exact dedicated profile, PID and OS creation time to match twice. Descendants are restricted to the captured Chrome family and checked again before termination. There is no global Chrome kill.
- Isolated verifiers use Playwright's owned BrowserServer launcher. A private ignored journal records process ownership without cookies, tokens, passwords or session payloads.
- Subsequent keep-alive cycles reap only journalled verifiers whose original controller is no longer alive with the recorded OS creation time. Living controllers and uncertain/reused PIDs are preserved. Reaper locks use the existing lease implementation.
- Pre-reboot refresh locks are recoverable even when Windows recycles their PID. Unknown/live owners remain protected.
- Independent market lanes remain isolated. A disposal failure in one EPP market must not suppress the other market results.

## Timeout hierarchy

EPP read-only verification uses the existing 60-second verifier contract consistently across CLI, native reuse and keep-alive. The recovery watchdog allows 25 minutes for the 10-minute human gate plus staging navigation, independent verification and cleanup. The scheduled task ceiling is 45 minutes; its trigger remains 15 minutes with `IgnoreNew`. These deadlines do not permit repeated credential submission or turn timeouts into authenticated sessions.

## Validation

Evidence is stored locally under `test-results/auth-review/` and ignored `.agent/auth-definitive-*.log` files. No session payloads belong in this document or Git.

- Regression suites cover publication failure, throwing disposal, replaced/recycled processes, active human gates, cross-market isolation, reboot locks, interrupted controllers and timing hierarchy.
- A real isolated Chromium fixture deliberately stalls CDP and verifies the exact-profile Windows fallback. It uses no Samsung session or storefront.
- A real owned-verifier controller interruption verifies journal reconciliation while preserving another active controller.
- Static/discovery/governance checks are separate from session runtime results. They do not homologate QST/DST business cases.

## Operator commands

```bash
node scripts/auth-keepalive-once.cjs --environment=S2 --publish
node scripts/auth-epp-keepalive-once.cjs --environment=S2 --allow-refresh --publish
```

Do not start repeated refresh commands while an existing lease/human gate is active. The existing refresh-all interface follows Base Store recovery; EPP reports its occupied identity as BUSY. BUSY is not proof of expiry.

## Runtime closeout

Session health, cleanup result and Jenkins publication are separate outcomes; closing a window alone is not authentication success.

The latest complete Base Store observation at 23:00 UTC proved all six identities HEALTHY. Independent EPP CO/CL checks at 22:52 UTC proved both identities and entitlements and published their sessions. A subsequent regional cycle proved CL again at 23:14 UTC but returned an inconclusive verifier result for CO. These observations do not establish continuous health or four healthy EPP programmes.

MX completed the configured activation action but canonical programme navigation returned to its access gate; independent server identity remained unproven. PE reached the official Samsung Account security-blocked page. Neither is classified as a generic Samsung product defect or authenticated merely from HTTP 200. Security denial is recorded before owned-window cleanup and retains the existing security retry policy. No additional programme code was invented.

The dashboard retains a recent exact-programme positive proof only while another check is VERIFYING/BUSY. A newer negative or inconclusive result takes precedence. This avoids flicker without concealing failures or extending the existing proof lifetime.

The real stalled-CDP fixture confirmed automatic closure and disconnection using the production ownership checks. The controller-interruption fixture reconciled its journal after the owned root exited. The final native EPP inventory found all four dedicated profiles closed. The shared PreQA2 browser was preserved; active verifier controllers are not orphan candidates.

The full refactor gate initially reported 1,970 passing and six failing governance tests. Five failures were old publication-before-closure expectations; one was a historical source-hash pin. Corrected expectations require closure independently of publication, while the hash audit now appends a source revision without rewriting historical hashes or functional results. Focused corrected tests and the separate executive/MX reporting checks passed. This is not a claim that the complete refactor wrapper was subsequently rerun successfully, nor QST/DST business-suite approval.

Final combined validation of the thirteen affected regression files passed **382/382, zero failures/skips**, using `node --test --test-concurrency=1`. The parallel attempt had one Windows inventory subprocess timeout; the same test passed in the serial run without assertion changes. Architecture validation passed. The original five MX WIP files remained byte-identical.

CO was reverified independently at 23:18 UTC after the inconclusive regional observation: identity, entitlement and storefront all accepted; session reused and published, owned-verifier cleanup had no unresolved process. CL's positive proof was at 23:14 UTC. MX and PE remain unproven/blocked as described above. These timestamps describe observations, not a guarantee of future provider availability.
