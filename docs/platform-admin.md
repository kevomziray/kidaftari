# KREDOO Platform Admin Console (`/platform-admin`)

Status: the main platform admin console. On 2026-12-30 the operational features
of the former `/admin` console were ported into `/platform-admin` and the legacy
`/admin` area, its separate login and its legacy action modules were removed.
Tenant auth, shop workflows, pricing definitions and tenant customer data remain
unchanged and protected.

## Discovery summary

- Stack: Next.js 15 App Router, React 19, strict TypeScript, Prisma 6 /
  PostgreSQL (Supabase), Vitest.
- Existing tenant auth: `lib/auth.ts`, `lib/tenant.ts`, `User`/`UserSession`
  tables and `kredoo_session` cookie. Tenant roles/permissions are separate.
- Former legacy admin: `/admin` with `PlatformAdmin`/`PlatformSession`/`PlatformAudit`
  and cookie `kredoo_admin`. Its business, catalogue, funnel, email, payment
  gateway and referral features were ported into `/platform-admin` with the new
  admin identity, RBAC, mandatory MFA, step-up re-auth and audit. The `/admin`
  routes and legacy auth/actions/scripts were then removed. Legacy `Platform*`
  database tables are retained read-only for historical audit continuity.
- Core read sources used (SELECT only in read-only transactions):
  `Business`, `User`, `BillingPayment`, `SmsMessage`, `Reminder`,
  `ServiceHeartbeat`, `UserSession` (aggregate counts only).
- Operational state changes now available in the console were ported from the
  former admin actions: plan assignment, business suspend/restore, SMS credit
  grants, pending billing payment confirm/cancel/delete, catalogue management,
  email provider settings and retries, payment gateway settings and referral
  reversal. Each requires a permission, a recent password step-up and writes an
  audit event. Refunds, device revocation, ownership transfer and similar
  operations with no existing approved command remain unavailable.
- Database is used as a shared database with real records. On 2026-12-23, at the
  owner's request to create the first admin login, both migrations were applied
  to the configured database after the first migration file was corrected (three
  captured console-warning lines were removed); the failed attempt was marked
  rolled back and both migrations then applied successfully. No disposable
  local/test database was available. Future admin migrations should still be
  trialled in a disposable database first.

## Isolation and security model

- New table namespace: `admin_*` only. No foreign keys or constraints are added
  to core tables. Core business IDs are stored as plain UUID values in admin
  tables.
- Core reads always execute inside a PostgreSQL `SET TRANSACTION READ ONLY`
  transaction (`lib/admin/data.ts`). A write attempt fails at the database
  layer. A separate database role with only SELECT grants is still recommended
  (see open approvals).
- Separate admin identity/session: `admin_users` + `admin_sessions`, cookie
  `kredoo_platform_admin` (HttpOnly, SameSite=Lax, Secure in production, 8-hour
  expiry). Tenant cookies are ignored.
- Password hashing: bcrypt cost 12. No default accounts or credentials; account
  provisioning is a CLI command that requires a 12+ character password through
  `PLATFORM_ADMIN_PASSWORD`.
- Login throttling: 5 failures per account in 15 minutes (hashed key,
  `admin_login_attempts`). Failed and successful sign-ins are audited.
- MFA: authenticator-app TOTP (RFC 6238, 6 digits, 30 seconds) as a second login
  step. The TOTP secret is AES-256-GCM encrypted at rest with the existing
  `AUTH_SECRET`-derived key. A correct password issues a five-minute challenge
  (hashed token, one active challenge per admin, five attempts); only a valid
  TOTP code or a single-use recovery code creates an admin session. Ten
  recovery codes are generated once and stored only as SHA-256 hashes. MFA
  failures are throttled across challenges (5 per 15 minutes), independent of
  password failures. MFA is enrolled/disabled in Admin settings with password
  step-up. MFA is mandatory: an admin without an enrolled authenticator is
  limited to `/platform-admin/mfa`; console pages redirect there, while admin
  APIs return 403 `mfa_required` and guarded server actions refuse the operation
  until enrolment completes. A password-only first login goes directly to the
  forced setup page.
- CSRF: server actions call the existing `assertSameOrigin()` checks. No broad
  CORS headers. No raw SQL console, database browser or generic editor.
- RBAC is enforced server-side in pages, server actions and API handlers.
  Pages show a 403 panel; route handlers return HTTP 401/403.
- Sensitive admin changes (role change, activation change, revoking another
  admin's sessions) require per-action password step-up. Operational changes
  require a 10-minute step-up window obtained by confirming the admin password
  (`ADMIN_STEP_UP_GRANTED`), bound to the current admin session. All are audited.
- Audit log: `admin_audit_logs`; migration adds triggers rejecting UPDATE,
  DELETE and TRUNCATE. No update/delete helpers exist in application code.
  Audit values are redacted recursively for keys containing password, secret,
  token, cookie, authorization, API key or credential.
- Admin tables have RLS enabled and PUBLIC/anon/authenticated privileges revoked
  in the migration.
- Every admin-owned write appends an audit event. Tenant session/device data is
  shown only as aggregate counts, never tokens/IPs/device identifiers; customer
  lists, debts, balances, payment histories and SMS bodies are never selected.

## Roles and permissions

Roles are defined in `lib/admin/roles.ts`; unknown roles receive no permissions.

| Role                      | Key permissions                                                                                                                                                                         |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Platform Owner            | all read permissions; support write/approve; notes; saved views; admin management; business, billing, SMS, catalogue, email, payment-gateway and referral management; settings          |
| Finance Administrator     | overview, businesses, plans, billing, support read, audit read, analytics read; business manage, billing manage, payment-gateway manage; own settings                                   |
| Customer Operations       | overview, businesses, plans, billing, support read/write, notes, saved views; business manage, billing manage, catalogue manage, referrals manage, analytics read, email read; settings |
| SMS Operations            | overview, businesses, SMS, health, support read, notes; SMS credit manage; settings                                                                                                     |
| Support Agent             | overview, businesses, support read/write, notes, saved views, settings                                                                                                                  |
| Security Auditor          | all read-only permissions including audit, admin list, catalogue, analytics, referrals and email read                                                                                   |
| Integration Administrator | overview, businesses, plans, billing, SMS, health, audit read, analytics read; email manage, payment-gateway manage; settings                                                           |

`admins:manage` and `support:approve` are Platform Owner only.

## Features delivered

### Category A — implemented safely

| Feature                                | Implementation                                                                                                                                                                                                                         |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Admin login/logout/admin identity      | `/platform-admin/login`, `admin_users`, `admin_sessions`                                                                                                                                                                               |
| MFA enrolment/verification             | `/platform-admin/settings/mfa`, TOTP challenge at `/platform-admin/login/mfa`, 10 one-time recovery codes, encrypted secret, audited enrolment/disable                                                                                 |
| Role-based access, server-side 401/403 | pages, server actions, `/api/platform-admin/*`                                                                                                                                                                                         |
| Overview                               | registrations, activated, inactive, paid conversion, plan distribution, collected/pending/failed payment attempts, estimated MRR/ARR, SMS totals/delivery/cost/credits, reminder counts, heartbeat, near-limit businesses              |
| Business directory                     | read-only search by name/tenant ID/owner name+phone/email/location, plan/status filters, pagination, saved views                                                                                                                       |
| Business detail                        | safe profile, subscription summary, aggregate counters, device/session count, masked directory contacts                                                                                                                                |
| Plans & subscriptions                  | read-only catalog and business renewal list                                                                                                                                                                                            |
| Billing                                | safe payment records, provider reference/callback presence, masked payer phone, collected/pending/failed totals                                                                                                                        |
| SMS operations                         | status/provider/type aggregates, cost, credits remaining, purchased top-up credits, failure counts; no bodies                                                                                                                          |
| Support notes and requests             | new admin tables; request fields reason/scope/reference/expiry/status; approval is tracking-only                                                                                                                                       |
| System health                          | scheduler heartbeat, queue depths from statuses, failure counts, status distributions                                                                                                                                                  |
| Audit                                  | append-only admin audit browser, action filter, snapshots                                                                                                                                                                              |
| Admin settings                         | own sessions + revoke other own sessions, saved views, admin list, role/activation/session management with step-up                                                                                                                     |
| Administrator management               | Platform Owner can add admins (name, email, phone, role, temporary password), change roles, activate/deactivate and revoke sessions; all changes require step-up and are audited. Phone is a contact field, not a login or MFA factor. |
| Health API                             | `GET /api/platform-admin/businesses`, `GET /api/platform-admin/audit` (no-store, admin-only)                                                                                                                                           |
| Business operations                    | business detail: assign plan (FREE/STARTER/PRO/ENTERPRISE), add SMS credits, suspend/restore access (suspends revokes all tenant sessions); step-up + audit                                                                            |
| Pending payment actions                | Billing page: mark paid through `applyPaidBilling`, cancel as not received (texts owner to repay), delete unpaid attempt; step-up + audit                                                                                              |
| Catalogue management                   | `/platform-admin/catalogue`: add/edit items, retire/restore, aliases/units; step-up + audit; `/products` revalidated                                                                                                                   |
| Funnel insights                        | `/platform-admin/insights`: 30-day analytics event funnel and latest events; read-only                                                                                                                                                 |
| Email operations                       | `/platform-admin/email`: provider settings (console/Resend/Postmark), test email, failed-email retry, email log with masked recipients; step-up + audit                                                                                |
| Payment gateway operations             | `/platform-admin/payments`: manual/PalmPesa/AzamPay configuration with encrypted credentials; step-up + audit                                                                                                                          |
| Referrals                              | `/platform-admin/referrals`: status counts, recent referrals, reverse rewarded referral; step-up + audit                                                                                                                               |
| Legacy admin history                   | Audit page shows recent historical events from the retired `/admin` console read-only                                                                                                                                                  |

### Category B — read-only until an approved core capability exists

- Refunds/adjustments; device revocation; ownership transfer.
- Invoicing, provider reconciliation states, webhook recovery/retries.
- Tenant-facing content/legal/pricing/SMS template editing.
- Support access sessions or impersonation (request tracking only; no access is
  created).
- Tenant customer notification composition; SMS provider/routing changes.

### Category C — blocked by missing architecture/data

- Churn (no cancellation/churn timestamp), upgrade/downgrade history (no
  queryable event stream), invoices (no invoice table), webhook delivery logs,
  provider routes/invoices, structured region field, branches/properties,
  activation telemetry beyond `onboardingCompletedAt`.
- Database-enforced read-only role for admin projections: not created because it
  would require grants on core tables (outside this scope). Runtime read-only
  transactions are implemented. Requires separate infrastructure approval.
- Admin password recovery/self-registration is not implemented (provision via
  script, reset via `--reset`). Admins can change their own password from Admin
  settings (current password step-up; other admin sessions are revoked). MFA
  enrolment is mandatory for all admin accounts before the console or its APIs
  can be used.
- CSV/data exports: not implemented.

## Files added

- `prisma/schema.prisma` — additive `Admin*` models mapped to `admin_*` tables
  only (no existing model changed).
- `prisma/migrations/20261223150000_platform_admin_console/migration.sql` —
  creates only `admin_*` tables/indexes/FKs, RLS/revoke statements, and the
  append-only triggers.
- `prisma/migrations/20261223160000_platform_admin_mfa/migration.sql` — adds
  only `admin_users.mfaEnabled` / `mfaSecretEncrypted` plus
  `admin_login_challenges` and `admin_recovery_codes` (RLS/revoke included).
  Both were applied to the configured database on 2026-12-23; see the discovery
  note about the first failed attempt and file correction.
- `prisma/migrations/20261230120000_platform_admin_phone/migration.sql` — adds
  the optional `admin_users.phone` contact column. Applied on 2026-12-30.
- `lib/admin/{roles,auth,audit,data,metrics,format,totp,action-state,operations-data}.ts`
- `app/platform-admin/` (login, console routes, server actions, catalogue/operations actions, isolated CSS)
- `components/platform-admin/*`
- `app/api/platform-admin/{businesses,audit}/route.ts`
- `scripts/platform-admin-create.ts`
- `tests/platform-admin-*.test.ts`
- `docs/platform-admin.md`

No existing app/core/auth/billing/SMS/legal/seed/migration files or core tables
were changed for the admin console. The migration work is limited to the two
`admin_*` migrations above.

## Legacy `/admin` removal

Removed on 2026-12-30 after porting its features:

- `app/admin/**`, `components/admin/**`, `app/actions/admin-*.ts`,
  `app/actions/catalog.ts`, `lib/platform-auth.ts`, `lib/platform-reset.ts`,
  `scripts/admin-create.ts`, `scripts/admin-reset-code.ts` and
  `tests/admin-reset.test.ts`.
- `package.json` legacy `admin:create` / `admin:reset-code` scripts replaced by
  `platform-admin:create`.
- `/admin` now has no route. The legacy cookie `kredoo_admin` is not read by any
  remaining code.
- Legacy `PlatformAdmin`, `PlatformSession`, `PlatformAudit` and
  `PlatformResetCode` tables are deliberately retained. Audit history from
  `PlatformAudit` is shown read-only on the new Audit page. No legacy login or
  session endpoint remains.
- After removing the routes, the legacy `PlatformAdmin` records were deactivated,
  all `PlatformSession` rows revoked and any open reset codes closed. Legacy audit
  rows remain readable with their historical admin email.
- The old forgot-password/reset-code flow was not ported because the new admin
  identity has no recovery phone. Recovery is via the provisioning script
  (`--reset`, `--reset --reset-mfa`) and MFA recovery codes; self-service
  password change remains available in Admin settings.

## Provisioning and deployment

1. Review both new migrations and apply them to a **disposable local/test
   database** first (`prisma migrate deploy`). They add no core columns, tables,
   indexes, privileges or data changes; they only create/extend `admin_*`
   objects.
2. Apply to production only with explicit approval.
3. Provision the first Platform Owner (no default credentials):

   ```powershell
   $env:PLATFORM_ADMIN_PASSWORD = '<at least 12 characters>'
   pnpm platform-admin:create `
     --email=admin@example.com --name="Platform Owner" --role=PLATFORM_OWNER
   Remove-Item Env:PLATFORM_ADMIN_PASSWORD
   ```

   Add `--reset` to update an existing account; existing sessions are revoked.
   Add `--reset-mfa` (with the same email) to disable MFA, remove recovery codes
   and revoke sessions when an administrator has lost both the authenticator and
   all recovery codes. This is a break-glass operation requiring database access;
   it is audited as `ADMIN_MFA_RESET_BY_CLI`.

4. No new runtime environment variables are required. The `PLATFORM_ADMIN_PASSWORD`
   variable is read only by the provisioning command. MFA encryption uses the
   existing `AUTH_SECRET`; changing `AUTH_SECRET` invalidates enrolled TOTP
   secrets (admins must re-enrol MFA).
5. After the first sign-in, the console sends you to `/platform-admin/mfa`; no
   other console page, admin action or admin API is available until MFA is
   active. Add the account to an authenticator app (manual secret entry),
   confirm a 6-digit code with your password, and store the ten recovery codes
   offline. Repeat for every admin account. After enrolment, future sign-ins
   require the password plus a TOTP or recovery code.
6. The migrations must be applied before sign-in works. Without the tables the
   console fails closed (login reports unavailable; no tenant access).

## Tests in this work

- `tests/platform-admin-policy.test.ts`: role matrix, least privilege, metrics,
  masking, audit redaction, no audit update/delete helpers, migration isolation
  and append-only triggers.
- `tests/platform-admin-data.test.ts`: read-only transaction enforcement,
  masked directory/billing projections, filter allow-listing, zero-safe
  overview and data-gap reporting.
- `tests/platform-admin-auth.test.ts`: tenant cookie cannot authenticate admin,
  dedicated cookie + active role required, expiry/revocation rejection, token
  hashing, login throttle, MFA challenge isolation/hashing, recovery-code
  consumption, MFA failure throttling, password step-up.
- `tests/platform-admin-totp.test.ts`: RFC 6238 vector, TOTP window, secret/URI
  generation, recovery-code uniqueness/format/hashing.
- `tests/platform-admin-api.test.ts`: 401 for unauthenticated/tenant-only
  callers, 403 for missing permission, safe masked 200 projection, no-store.
- `tests/platform-admin-operations.test.ts`: plan changes, access suspension and
  session revocation, SMS credit validation, payment confirmation/deletion
  guards, Postmark settings encryption and payment gateway validation.
- `tests/platform-admin-admins.test.ts`: Platform Owner admin creation, email
  uniqueness, password validation, role assignment and audit entry; permission
  and step-up enforcement.
- `tests/catalog.test.ts`: admin catalogue permission/step-up checks and audit
  entries (plus existing shop catalogue-import tests).

These tests use mocks only; no database, SMS, email, payment or webhook calls are
made. Database integration verification (migration application, read-only
role/transaction against real PostgreSQL) was not possible in this environment
and remains a deployment step.

Verified on 2026-12-30: 28 test files / 208 tests passed, lint 0 errors, type
check passed, production build passed. Earlier on 2026-12-23 both admin
migrations were applied and `admin@avast.co.tz` was provisioned, then MFA was
enabled. The `/admin` console and its routes are removed; `/platform-admin` is
the sole admin console.

## Open decisions / approvals

- Approve or reject a dedicated read-only PostgreSQL role and deployment
  credentials for admin projections.
- Admin forgot-password recovery and any export capability still need approval.
  Self-service password change is available in Admin settings. MFA enrolment is
  enforced for all admin roles.
- Decide whether missing operations (refunds, device revocation, ownership
  transfer, invoicing/reconciliation, SMS provider routing) should be designed as
  documented, permission-checked domain services; until then they remain
  unavailable.
