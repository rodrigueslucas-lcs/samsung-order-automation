# SAP Cloud Logging for QA

This optional integration reuses the local dedicated-Chrome/CDP pattern. It is not required to install the framework or execute unrelated QST/DST scenarios. It does not change Jenkins jobs, export browser sessions, save dashboards, change index settings or delete logs.

## Local corporate configuration

Configure `playwright/.auth/kibana.local.json` in the authorized environment. This ignored file binds an explicitly approved environment (`S1`, `S2` or `S3`) to its own SAP Cloud Logging URL and optional login user. Do not infer an environment from the hostname. The S2/S3 deployments have different hosts.

The operator's password can be supplied by `KIBANA_PASSWORD`, or on Windows through the ignored `playwright/.auth/kibana-credential.dpapi` file. That file contains Windows current-user DPAPI ciphertext, not a portable credential. Provision it interactively using `Read-Host -AsSecureString | ConvertFrom-SecureString` and write the ciphertext locally. Never put a password in a command argument, repository file, screenshot or report. Other Windows accounts/machines and Jenkins must provision their own corporate-authorized authentication; copying this profile or password store is not supported.

```bash
npm run kibana:bootstrap
npm run kibana:health
```

Bootstrap uses a separate persistent Chrome profile and loopback CDP port **9224**. PreQA2 port 9223 and personal browsers are untouched. An occupied port must prove the exact dedicated profile before reuse. Concurrent operations fail BUSY. A dead local operation can release its lease only with exclusive reaper ownership and unchanged owner token; age alone never authorizes takeover.

The SAP form may use English or Portuguese. Bootstrap fills the configured email and protected password, including when both fields appear together, submits the login once and waits for **TOTP Two-Factor Authentication** before selecting it. A healthy Discover session is reused without loading credentials. The operator enters the Authenticator code and advances manually. Codes are never read or stored. The dedicated Chrome stays available for that human step and later read-only queries; CLI exit disconnects CDP without terminating the persistent Chrome.

A captured HTTP500 at the SAML ACS return is not proof of incorrect MFA or an expired session. Preserve that failure. One GET to Discover can establish whether the same session was accepted; never replay the SAML POST or automatically request another MFA code. READY requires the approved host and actual Discover controls, with no tenant-selection modal obscuring them. Global tenant confirmation changes only the local session selection, not shared dashboards.

`npm run kibana:keepalive` is disabled unless the local corporate configuration explicitly permits it (`keepAliveAllowed`). No background scheduler or automatic login recovery is installed. Corporate policy approval remains required before enabling periodic activity.

## Correlated read-only queries

```bash
npm run kibana:query -- --market CO --from 2026-12-08T15:00:00Z --to 2026-12-08T15:15:00Z --log-id APPROVED_CORRELATION_ID --exception TargetException
```

Use the actual execution window and correlation identifier, not the example values. Supported filters include order, payment mode, logger, message, exception, log ID/correlation, level, build and explicit market site. Windows and Jenkins can invoke the same npm command without shell environment assignment.

The adapter observes Discover's own authenticated POST to `/internal/search/opensearch-with-long-numerals`, verifies the exact host and `logs-json-*` index, and uses typed read-only search DSL. Transport pseudoheaders are removed; runtime identity headers remain only in memory. The interval is bounded to 24 hours. Actual source records must first prove the requested field names exist in this environment. An unobserved field produces `KIBANA_FIELD_CONTRACT_REQUIRED`, never a claim that no matching logs exist. Current exception search is explicitly over the observed `logs.message` field; it is not a claim about every possible exception field.

Results distinguish `QUERY_SUCCEEDED`, `NO_EXECUTION_LOGS`, `EXCEPTION_NOT_OBSERVED` and `MATCHING_EXCEPTION_OBSERVED`. A separate correlated baseline must contain logs before absence of an exception can be reported. Partial/running/timed-out searches, failed shards and lower-bound counts are rejected. No status independently means that a business TC passed or that an RT recurred.

Output contains counts and hashed document fingerprints, not raw messages, customer data, session identifiers, tokens or headers. With `SMB_EVIDENCE_DIR`, the same sanitized JSON can be attached through the existing QST/DST/Allure evidence flow. Jenkins preparation is opt-in and requires a separately authorized local profile on its execution host; no active job was modified.
