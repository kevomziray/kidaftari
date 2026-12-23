# KREDOO Platform Admin Console (`/platform-admin`)

Status: additive, isolated, read-only oversight console. The existing shop
application, `prisma` core models/tables, pricing, billing, SMS behaviour,
tenant auth and the legacy `/admin` console are untouched.

## Discovery summary

- Stack: Next.js 15 App Router, React 19, strict TypeScript, Prisma 6 /
  PostgreSQL (Supabase), Vitest.
- Existing tenant auth: `lib/auth.ts`, `lib/tenant.ts`, `User`/`UserSession`
  tables and `kredoo_session` cookie. Tenant roles/permissions are separate.
- Existing legacy admin: `/admin`, `lib/platform-auth.ts` (`PlatformAdmin`,
  `PlatformSession`, `PlatformAudit`), cookie `kredoo_admin`. It contains
  mutating operations. **It was not changed** because the scope lock forbids
  changing existing auth/workflows. The new console does not reuse its identity
  or its mutation actions.
- Core read sources used (SELECT only in read-only transactions):
  `Business`, `User`, `BillingPayment`, `SmsMessage`, `Reminder`,
  `ServiceHeartbeat`, `UserSession` (aggregate counts only).
- Core commands that could change state (subscription change, suspend, credits,
  refund, device revoke, ownership transfer) are not exposed as documented,
  permission-checked domain services. Therefore they are read-only in the new
  console; see the implementation map.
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
  admin's sessions) require password step-up and are audited.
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

| Role                      | Key permissions                                                                             |
| ------------------------- | ------------------------------------------------------------------------------------------- |
| Platform Owner            | all read permissions, support write/approve, notes, saved views, admin management, settings |
| Finance Administrator     | overview, businesses, plans, billing, support read, audit read, own settings                |
| Customer Operations       | overview, businesses, plans, billing, support read/write, notes, saved views, settings      |
| SMS Operations            | overview, businesses, SMS, health, support read, notes, settings                            |
| Support Agent             | overview, businesses, support read/write, notes, saved views, settings                      |
| Security Auditor          | all read-only permissions including audit and admin list                                    |
| Integration Administrator | overview, businesses, plans, billing, SMS, health, audit read, settings                     |

`admins:manage` and `support:approve` are Platform Owner only.

## Features delivered

### Category A — implemented safely

| Feature                                | Implementation                                                                                                                                                                                                            |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Admin login/logout/admin identity      | `/platform-admin/login`, `admin_users`, `admin_sessions`                                                                                                                                                                  |
| MFA enrolment/verification             | `/platform-admin/settings/mfa`, TOTP challenge at `/platform-admin/login/mfa`, 10 one-time recovery codes, encrypted secret, audited enrolment/disable                                                                    |
| Role-based access, server-side 401/403 | pages, server actions, `/api/platform-admin/*`                                                                                                                                                                            |
| Overview                               | registrations, activated, inactive, paid conversion, plan distribution, collected/pending/failed payment attempts, estimated MRR/ARR, SMS totals/delivery/cost/credits, reminder counts, heartbeat, near-limit businesses |
| Business directory                     | read-only search by name/tenant ID/owner name+phone/email/location, plan/status filters, pagination, saved views                                                                                                          |
| Business detail                        | safe profile, subscription summary, aggregate counters, device/session count, masked directory contacts                                                                                                                   |
| Plans & subscriptions                  | read-only catalog and business renewal list                                                                                                                                                                               |
| Billing                                | safe payment records, provider reference/callback presence, masked payer phone, collected/pending/failed totals                                                                                                           |
| SMS operations                         | status/provider/type aggregates, cost, credits remaining, purchased top-up credits, failure counts; no bodies                                                                                                             |
| Support notes and requests             | new admin tables; request fields reason/scope/reference/expiry/status; approval is tracking-only                                                                                                                          |
| System health                          | scheduler heartbeat, queue depths from statuses, failure counts, status distributions                                                                                                                                     |
| Audit                                  | append-only admin audit browser, action filter, snapshots                                                                                                                                                                 |
| Admin settings                         | own sessions + revoke other own sessions, saved views, admin list, role/activation/session management with step-up                                                                                                        |
| Health API                             | `GET /api/platform-admin/businesses`, `GET /api/platform-admin/audit` (no-store, admin-only)                                                                                                                              |

### Category B — read-only until an approved core capability exists

- Tenant/business suspend or restore; subscription assign/change; SMS credit
  grant/refill; refunds/adjustments; device revocation; ownership transfer.
- Invoicing, refunds, provider reconciliation states, webhook recovery/retries.
- Tenant-facing content/legal/pricing/SMS template editing.
- Support access sessions or impersonation (request tracking only; no access is
  created).
- Tenant messages/notifications/test sends; provider/routing changes.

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
- `lib/admin/{roles,auth,audit,data,metrics,format,totp,action-state}.ts`
- `app/platform-admin/` (login, console routes, server actions, isolated CSS)
- `components/platform-admin/*`
- `app/api/platform-admin/{businesses,audit}/route.ts`
- `scripts/platform-admin-create.ts`
- `tests/platform-admin-*.test.ts`
- `docs/platform-admin.md`

No existing app/core/auth/billing/SMS/legal/seed/migration files or core tables
were changed.

## Provisioning and deployment

1. Review both new migrations and apply them to a **disposable local/test
   database** first (`prisma migrate deploy`). They add no core columns, tables,
   indexes, privileges or data changes; they only create/extend `admin_*`
   objects.
2. Apply to production only with explicit approval.
3. Provision the first Platform Owner (no default credentials):

   ```powershell
   $env:PLATFORM_ADMIN_PASSWORD = '<at least 12 characters>'
   node --env-file=.env --import tsx scripts/platform-admin-create.ts `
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

These tests use mocks only; no database, SMS, email, payment or webhook calls are
made. Database integration verification (migration application, read-only
role/transaction against real PostgreSQL) was not possible in this environment
and remains a deployment step.

Verified on 2026-12-23: 27 test files / 198 tests passed, lint 0 errors, type
check passed, production build passed. A local production server check confirmed
that an unauthenticated admin request redirects to the admin login, a tenant
cookie cannot enter the console, the admin API returns 401 without an admin
session, the login page returns noindex metadata, and the existing landing page,
tenant login and legacy `/admin` still respond. Both admin migrations were later
applied successfully and a Platform Owner (`admin@avast.co.tz`) was provisioned
with MFA not yet enrolled; first sign-in is forced to MFA setup. Live
password/auth sign-in was not exercised with a browser in this environment.

## Open decisions / approvals

- Decommission or restrict the legacy mutating `/admin` console. It is outside
  this scope lock and still exists with its own admin identity and mutations.
  Recommended before treating `/platform-admin` as the only admin surface.
- Approve or reject a dedicated read-only PostgreSQL role and deployment
  credentials for admin projections.
- Admin forgot-password recovery and any export capability still need approval.
  Self-service password change is available in Admin settings. MFA enrolment is
  enforced for all admin roles.
- Decide whether any missing core commands should be designed as documented,
  permission-checked domain services; until then those features remain read-only.
