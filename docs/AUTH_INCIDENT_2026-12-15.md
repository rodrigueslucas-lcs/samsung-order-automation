# Targeted authentication incident

The operator reported missing password continuation and retained windows after manual CAPTCHA completion in PE Base Store FIRST and MX EPP FIRST. A read-only inspection of the dedicated PE browser proved `/iam/error/authorize`, error 400, with no password or CAPTCHA control. This is an ended authorization, not proof of an incorrect password. The observed MX EPP browser had returned to the programme root; that alone does not prove an authenticated exported session.

Three automation defects were corrected:

- SECOND recovery now depends on its own market FIRST. PE human verification cannot defer CO SECOND when CO FIRST is healthy. All FIRST recovery actions still finish before the SECOND phase starts.
- The refresh follower also scopes FIRST state to the requested market. A completed cycle with a queued SECOND reports BUSY, not a failed login. Publication still requires the verified bundle acknowledgement.
- A positively verified FIRST browser closes before its independent SECOND human wait. Pending-close fingerprints remain bound to the exact browser; another Account challenge is preserved. The updated in-memory checkpoint prevents a later finalization from restoring an already cleared close request. An incomplete account pair is not published as READY.

Validation: 153 focused login-handoff, market-isolation, follower, lifecycle and termination tests passed. They include real Chromium terminal-window cleanup during transient verification, preservation of a newer human challenge, exact browser fingerprint checks, and a failed recovery followed by healthy cleanup in a later cycle. These tests are technical evidence, not a claim that all operator sessions are healthy.

Live attempts use existing refresh/keep-alive mechanisms and leases. A competing owner is preserved. No password is retried on an ended authorization, no CAPTCHA/MFA is bypassed, and no healthy identity is deliberately renewed. Automatic password continuation and closure of the newly recovered operator sessions remain subject to live verification; the incident is not declared fully resolved from unit tests alone.

## Subsequent evidence and EPP correction

PE FIRST completed real fresh storefront verification. Its normal refresh logged automatic dedicated-Chrome closure, and a subsequent scoped keep-alive reported HEALTHY, READY and an updated Jenkins publication. The later regional cycle also proved CO SECOND HEALTHY. This confirms the account isolation and actual automatic PE closure, without closing a personal browser.

The live MX EPP password route showed an empty password field, no CAPTCHA/MFA, and a recorded previous password attempt. The existing guard classified that ambiguous prior outcome as exit 79, misleadingly requesting human CAPTCHA completion and retaining the window. It now produces `AUTH_PASSWORD_OUTCOME_UNPROVEN`, an ended non-human outcome. It never resubmits that password. Closure requires the exact ended marker, recorded attempted password, matching EPP scope, a visible native password page and repeated absence of CAPTCHA/MFA. New pages, changed authorizations and unrelated content prevent closure.

Exact `PROGRAM_PROOF / COMMERCE_CONTENT_NOT_RENDERED` evidence is separately classified as a programme-render block and recorded for maintenance. It does not become a security denial, incorrect-password conclusion or new CAPTCHA request. Generic timeouts, HTTP 400 and unrelated auth/network errors do not match that rule.

The EPP-specific regression group passed 111 tests, including a real Chromium fixture that closed the ended empty-password window without submitting credentials. This group overlaps earlier tests and must not be added to their counts as unique cases. A subsequent live MX attempt ended at programme proof with `COMMERCE_CONTENT_NOT_RENDERED`; its dedicated browser was no longer attachable afterwards. A fully fresh live MX EPP credential-to-programme journey remains unproven; no healthy status or successful password continuation is inferred from these technical checks.

A further live CL inspection found an ENDED attempt retained on the same-market `/cl/login/authorize` callback. Ended cleanup previously allowed `login/returnURL` only. The observed staging authorize callback is now allowed under the same ENDED/non-human and exact-profile conditions. Account/QR, Production and business pages remain protected. Real post-password CAPTCHA/MFA also retains its human status rather than being classified as an ended ambiguous password. The consolidated callback/human-preservation group passed 151 tests; these overlap the earlier groups.

The refresh-enabled EPP keeper now attempts pending terminal cleanup before network verification under its existing lease. A human checkpoint and a read-only cycle keep their browser protections. Programme entry can also recognize a fresh automatic Samsung Account redirect when no Account page was retained. The new attempt gets its own credential audit. A retained login does not authorize replay.

The combined focused group passed 160 tests. Local Chromium fixtures proved terminal closure before an unsuccessful verification and one synthetic password submission after a simulated redirect. These results do not establish live SSO readiness. The last CL bootstrap timeout remains inconclusive.
