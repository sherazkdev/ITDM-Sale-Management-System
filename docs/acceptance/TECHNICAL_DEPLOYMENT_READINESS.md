# ITDMS technical deployment readiness

## Scope and status

This rehearsal uses synthetic data on Windows, PostgreSQL 16.8 in Docker, and production builds of Express and Next.js. The starting GitHub checkpoint was `87e74eb4171728c1abf5de4aa9c00f1c0ad955e4` on `backup/frontend-ui-polish-2026-12-31`. The existing review environment and its data were preserved.

The isolated build is technically ready for client UAT. Client business decisions and deployment sign-off remain open.

## Technical fixes

- The Next.js API proxy now returns empty upstream responses without constructing an invalid response body. It preserves headers on HTTP 204 and 304, forwards HEAD, and validates browser origins for mutations before handing the request to Express. The existing cookie-session and CSRF controls continue to apply.
- Express trusts forwarded request information only when explicitly configured for a single trusted proxy. Production mode previously enabled unrestricted proxy trust, which emitted a rate-limit warning during login. Configure `ITDMS_TRUST_PROXY=1` only when the trusted proxy is the single path to Express. Leave it unset or set it to `0` for a direct listener. [Express reverse-proxy guidance](https://expressjs.com/guide/behind-proxies/)
- Desktop and mobile sidebar links load on navigation. During the first Edge run, repeated sidebar prefetches made hundreds of authenticated session checks and exhausted the session allowance. Authentication, route checks, and rate limits still apply to navigation.

No schema or business-rule change was needed. This work preserved existing permissions and the Budget Allocation rules under review.

## Builds and test evidence

| Check | Result |
| --- | --- |
| Express production build | TypeScript production emit passed with declarations and source maps. The output directory was isolated. The initial build in a junction-based checkout hit TypeScript declaration resolution errors, so the verified build resolved dependencies from the original workspace and emitted to the isolated directory. |
| Next.js production build | Production compilation, build-time types, and static generation passed. Existing unused-variable lint warnings in the invoice form and budget validators are informational. |
| TypeScript | API and web checks passed. |
| Frontend Vitest | 127 passed across 27 files. |
| API Vitest | 203 passed across 62 files in the complete run. The subsequent focused run exercises the final Express proxy change. |
| Focused security regression after the Express fix | 23 passed across 4 files, covering proxy configuration, rate limiting, cookie CSRF, and log redaction. |
| Windows packaging and backup wrapper | 9 passed, including manifest checks and the scheduled-backup guard. No task was registered. |
| Backup safety checks | 5 passed using the existing assertions with their local fixture guard adapted to the isolated Docker database. These cover missing storage, lock ownership, available space, error redaction, and default retention. |
| Legacy Unicode regression | 1 passed on WIN1252. Unsupported queries returned HTTP 422, and an accented search worked. Native UTF-8 search also ran in the API suite. |

## Database readiness and recovery

- Prisma validation passed. All 30 migrations applied to a fresh UTF-8 database. A separate synthetic copy containing employee, stock, custody, financial, roles and audit data upgraded from 21 to 30 migrations. The original columns matched across 34 tables, 21 containing data. All migration file checksums matched history. The constraint check found zero unvalidated constraints, and the original PO amount remained exactly USD 20,630.50.
- Prisma's schema diff lists SQL-managed search indexes and two nullable partial unique indexes on payment references and movement idempotency keys. The database catalog confirmed 23 trigram indexes and both partial unique indexes. The versioned SQL migrations remain the deployment path.
- The existing backup command created a SQL dump, manifest and attachment archive. The existing restore command created a new isolated database. Row counts and sorted row hashes matched for all 37 tables, 31 containing data. The check included employees, inventory, issues and returns, PO/LVO and lines, contracts, invoices, payments, budgets, support, roles, and audit records. The restored attachment matched its recorded SHA-256 and size. The stock balance was exactly 8.75 and the invoice payment was exactly USD 4,000.01.
- One new PostgreSQL container and one named volume were used. The image `postgres:16.8-alpine` was reused. Its volume held about 166 MiB during the rehearsal. No other Docker resources were cleaned up, and the exercise produced no new image or build cache.

### Legacy WIN1252 migration plan

1. Inventory the candidate database and confirm its PostgreSQL major version, encoding, collation, installed extensions, Prisma migration history, available space, and attachment storage. Agree on backup retention, the write pause, and ownership of the rollback decision.
2. Take a database dump and attachment archive during the same write pause. Preserve and verify the backup before any cutover. Export using `pg_dump --encoding=UTF8` and restore into a newly named UTF-8 database with the agreed locale, using `ON_ERROR_STOP` and the environment's authorized restore user. The rehearsal used this approach on a WIN1252 fixture and retained its accented text. The new UTF-8 database then stored and retrieved Urdu and emoji.
3. Check migration history, constraints, sequence positions, linked rows, financial totals and audit history. Reconcile every attachment with its database metadata. Verify login, roles, reports, search, and new UTF-8 writes on the restored target.
4. Switch application configuration only after operator authorization. Retain the original database and pre-cutover backup through the agreed verification window. If rollback is required after writes resume, reconcile new transactions before redirecting the application to the prior database.

## Browser and authentication

Microsoft Edge 159.0.4402.78 passed 25 checks in a single signed-in desktop run, including all eight management modules, the separate PO and LVO routes, Actions and Edit Pickers, fixed assets and consumables, dashboard, and Unicode Global Search navigation. The run downloaded a file from the Reports screen, checked CSV, XLSX, and PDF responses across nine report types, and checked the official issuance and return workbooks. The same session completed without HTTP 429 responses, server errors, or uncaught client errors. A 390 × 844 Edge run also passed sign-in, mobile sidebar navigation, and Employee Actions availability.

The normal sign-in form sent credentials in a POST body, completed a session with a Secure, HttpOnly cookie, and reached the dashboard without credentials in the URL. The earlier observation of credentials in a URL remains recorded in the [client requirements audit](CLIENT_REQUIREMENTS_FINAL_AUDIT.md) for release investigation. The earlier behavior was not reproduced in this rehearsal.

RBAC tests exercised Superadmin, Manager, IT Staff, and restricted accounts, including financial records, personal fields, and unauthorized routes. The synthetic attachment download required authorization. The live log redacted session cookies and login Set-Cookie values. It contained neither the rehearsal session secret nor its database password. The repository check covered tracked environment and private-key filenames, Git history filenames, and common private-key or credential markers in the current tree. Environment examples remained in version control.

The optional ORLEN SVG is missing from the repository and returned HTTP 404 in the browser. The existing text fallback rendered. An authorized client asset is required to replace the fallback.

### Follow-up security review

The historical sign-in HTML omitted a form method. Browsers submit such forms with GET if the JavaScript handler is unavailable, which can expose submitted values in the address bar and history. This is a credible source of the historical issue. The affected accounts and environment remain unverified. [Browser form submission behavior](https://developer.mozilla.org/en-US/docs/Web/API/HTMLFormElement/method)

Sign-in is now enabled after hydration and has a POST-only native fallback to a clean login navigation. The configured sign-in API still uses a JSON POST and a session cookie. Password-change and account-creation forms also declare POST. Login redirects carry a local pathname and a recognized reason when needed. They discard unexpected query fields and prohibit caching and referrer disclosure on the login response. API access logs retain method, path, status, request ID and timing while excluding query strings, headers and bodies. Unexpected credential-route errors exclude the exception payload. The nginx staging example records paths in its access log. The deployed ingress and external monitoring configuration still require operator verification. [OWASP logging guidance](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html)

If a real password was entered and appeared in a URL, rotate it through the authorized account owner and invalidate affected sessions. Revoke any exposed session token. Ask the environment owner to check affected histories, access logs and telemetry under the client incident-handling process without copying secrets into tickets or reports. Historical exposure review and any client credential rotation remain with the authorized environment owner. [OWASP guidance on exposure in URL query strings](https://community.owasp.org/vulnerabilities/Information_exposure_through_query_strings_in_url)

Client scenarios, roles, acceptance checks and the five pending Budget decisions are in the [client UAT handover](CLIENT_UAT_HANDOVER.md).

The follow-up passed 40 focused API tests, all 137 frontend tests, both TypeScript checks, and both production builds. Two Microsoft Edge scenarios passed against the isolated production builds. They covered sign-in and sign-out, the protected-page return, historical query cleanup, the native POST fallback, password-form methods, browser navigation history and the audit CSV. The live API log retained sign-in events without recording the test password, database password, or session secret.

## Local review and deployment gates

- Isolated local review is available at [Sign in](http://127.0.0.1:3046/login), [Dashboard](http://127.0.0.1:3046/dashboard), [Inventory Details](http://127.0.0.1:3046/assets), [Reports](http://127.0.0.1:3046/reports), and [API readiness](http://127.0.0.1:3044/api/v1/health/ready). The seeded review account is `uat.admin`. Its temporary credentials are stored only in local ignored rehearsal configuration.
- The five Budget Allocation questions remain open. They cover utilization at posting versus payment, Budget Head classification versus individual limits, the meaning of Status, the permitted scope of Allocate For, and the over-budget response. The Annual Contracts shared Budget Head source also depends on client confirmation. [Pending Budget decisions](../../BUDGET_PENDING_CLIENT_DECISIONS.md)
- The client environment still requires operator sign-off on TLS and the proxy path, authorized database and backup access, restore and cutover, client account and role acceptance, and desktop Excel print approval. No application or database was deployed to a client server. [Client confirmations](CLIENT_PENDING_CONFIRMATIONS.md)
- The backup branch is `backup/technical-deployment-readiness-2027-01-02`. The handoff records the exact remotely verified commit. [GitHub backup branch](https://github.com/sherazkdev/ITDM-Sale-Management-System/tree/backup/technical-deployment-readiness-2027-01-02)
