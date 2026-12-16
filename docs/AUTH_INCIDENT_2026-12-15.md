# Targeted authentication incident

The operator reported missing password continuation and retained windows after manual CAPTCHA completion in PE Base Store FIRST and MX EPP FIRST. A read-only inspection of the dedicated PE browser proved `/iam/error/authorize`, error 400, with no password or CAPTCHA control. This is an ended authorization, not proof of an incorrect password. The observed MX EPP browser had returned to the programme root; that alone does not prove an authenticated exported session.

Three automation defects were corrected:

- SECOND recovery now depends on its own market FIRST. PE human verification cannot defer CO SECOND when CO FIRST is healthy. All FIRST recovery actions still finish before the SECOND phase starts.
- The refresh follower also scopes FIRST state to the requested market. A completed cycle with a queued SECOND reports BUSY, not a failed login. Publication still requires the verified bundle acknowledgement.
- A positively verified FIRST browser closes before its independent SECOND human wait. Pending-close fingerprints remain bound to the exact browser; another Account challenge is preserved. The updated in-memory checkpoint prevents a later finalization from restoring an already cleared close request. An incomplete account pair is not published as READY.

Validation: 153 focused login-handoff, market-isolation, follower, lifecycle and termination tests passed. They include real Chromium terminal-window cleanup during transient verification, preservation of a newer human challenge, exact browser fingerprint checks, and a failed recovery followed by healthy cleanup in a later cycle. These tests are technical evidence, not a claim that all operator sessions are healthy.

Live attempts use existing refresh/keep-alive mechanisms and leases. A competing owner is preserved. No password is retried on an ended authorization, no CAPTCHA/MFA is bypassed, and no healthy identity is deliberately renewed. Automatic password continuation and closure of the newly recovered operator sessions remain subject to live verification; the incident is not declared fully resolved from unit tests alone.
