# KREDOO

**Your Digital Credit Notebook** — a simple, mobile-first credit notebook for Tanzanian businesses.

Stage 4 adds tenant-safe customer creation, readable customer numbers, search and balance filters, customer editing and deactivation, customer financial summaries, and running transaction histories on top of the secure Stage 3 account foundation.

## Technology

- Next.js App Router + TypeScript
- Tailwind CSS
- PostgreSQL + Prisma ORM
- ESLint + Prettier
- Tanzania defaults: `Africa/Dar_es_Salaam` and `TZS`

## Project structure

```text
app/           Routes, layouts, server actions, loading/error pages
components/    Reusable UI and feature components
hooks/         Client-side reusable hooks
lib/           Shared utilities and infrastructure
server/        Server-only composition point for future domain services
services/      Feature service contracts as the application grows
prisma/        Prisma schema and migrations
types/         Shared TypeScript types
public/        Static assets
```

## Requirements

- Node.js 20.19+ (Node 22 LTS recommended)
- pnpm 11+
- PostgreSQL 15+

## Setup

1. Copy the environment template:

   ```powershell
   Copy-Item .env.example .env
   ```

2. Set `DATABASE_URL` in `.env` to a PostgreSQL database you control.

3. Generate strong values for `AUTH_SECRET` and `CRON_SECRET` (at least 32 random bytes each).

4. Install dependencies:

   ```powershell
   pnpm install
   ```

5. Apply the committed database migrations:

   ```powershell
   pnpm db:deploy
   ```

6. Add development demo data (never use this for production data):

   ```powershell
   pnpm db:seed
   ```

7. Start development:

   ```powershell
   pnpm dev
   ```

   Open [http://localhost:3000](http://localhost:3000).

## Environment variables

| Variable                 | Required     | Purpose                                                    |
| ------------------------ | ------------ | ---------------------------------------------------------- |
| `DATABASE_URL`           | Yes          | PostgreSQL connection string                               |
| `AUTH_SECRET`            | Yes          | High-entropy secret for secure authentication              |
| `CRON_SECRET`            | Production   | Protects future scheduled job calls                        |
| `APP_ORIGIN`             | Production   | Comma-separated permitted app origins                      |
| `SMS_PROVIDER`           | No           | `console`, `webhook`, or `nextsms`                         |
| `SMS_SENDER_ID`          | No           | Default sender label used when a provider is enabled       |
| `SMS_WEBHOOK_URL`        | No           | Adapter endpoint for a custom SMS provider                 |
| `SMS_WEBHOOK_TOKEN`      | No           | Secret used by the webhook SMS adapter                     |
| `NEXTSMS_API_TOKEN`      | With NextSMS | Bearer token from NextSMS → Customization → API Keys       |
| `NEXTSMS_SENDER_ID`      | With NextSMS | Approved Sender ID; falls back to `SMS_SENDER_ID`          |
| `NEXTSMS_BASE_URL`       | No           | Defaults to `https://messaging-service.co.tz`              |
| `NEXTSMS_CALLBACK_TOKEN` | With NextSMS | Delivery callback verify token; matches the dashboard      |
| `ALLOW_PRODUCTION_SEED`  | No           | Must be `true` to deliberately allow a production seed run |

Never commit `.env` or put secrets in `NEXT_PUBLIC_*` variables.

## Commands

| Command                            | Purpose                                               |
| ---------------------------------- | ----------------------------------------------------- |
| `pnpm dev`                         | Run the development server                            |
| `pnpm lint`                        | Run ESLint                                            |
| `pnpm test`                        | Run authentication, authorization, and customer tests |
| `pnpm typecheck`                   | Check TypeScript without emitting files               |
| `pnpm format`                      | Check formatting with Prettier                        |
| `pnpm format:write`                | Apply Prettier formatting                             |
| `pnpm db:validate`                 | Validate the Prisma schema                            |
| `pnpm db:generate`                 | Generate Prisma Client                                |
| `pnpm db:migrate -- --name <name>` | Create/apply a local migration                        |
| `pnpm db:deploy`                   | Apply committed migrations in production              |
| `pnpm db:seed`                     | Insert idempotent development demo data               |
| `pnpm db:verify`                   | Read-only verification of the seeded Stage 2 data     |
| `pnpm build`                       | Generate Prisma Client and produce a production build |
| `pnpm start`                       | Run the production server after building              |

## Plans and billing

| Plan    | Price            | Customers | SMS each month |
| ------- | ---------------- | --------- | -------------- |
| Free    | 0                | 30        | 10             |
| Starter | TZS 5,000/month  | 300       | 100            |
| Pro     | TZS 15,000/month | unlimited | 500            |

Every SMS spends one credit from the business wallet. The monthly allowance is granted lazily the
first time a credit is spent after 30 days, so no scheduler is required for billing. Extra credits
are sold in bundles of 100 or 500 at TZS 25 each.

`/billing` (owner only) shows the plan, usage, wallet balance and payment history, and starts a plan
change or top-up. An administrator can change a plan, suspend access, grant SMS credits and review
pending payments from `/platform-admin` (business page and Billing page).

Payments run through AzamPay: set `AZAMPAY_CLIENT_ID`, `AZAMPAY_CLIENT_SECRET`, `AZAMPAY_ENV`
(`sandbox` or `production`) and `AZAMPAY_CALLBACK_SECRET`, then point AzamPay's callback at
`/api/payments/azampay/callback?secret=<AZAMPAY_CALLBACK_SECRET>`. Without credentials the app
records a pending payment and an administrator confirms it manually — so billing is usable before
the merchant account is live.

## Catalogue and platform admin

Item names are curated centrally so shops never invent their own spellings. The catalogue holds
names, units and search aliases — **never prices**. A shop imports items from the catalogue on the
Items page, then sets its own price; that price belongs to the business and is snapshotted onto each
credit line when it is sold.

Platform administrators are a separate identity from shop users, with their own `admin_*` tables,
session cookie and `/platform-admin` area. MFA is mandatory before the console can be used.
Create the first one from the command line; the password is read from the environment and only its
bcrypt hash is stored:

```powershell
$env:PLATFORM_ADMIN_PASSWORD = '<at least 12 characters>'
pnpm platform-admin:create --email=admin@example.com --name="Platform Owner" --role=PLATFORM_OWNER
Remove-Item Env:PLATFORM_ADMIN_PASSWORD
```

After first sign-in the admin is enrolled in authenticator-app MFA and receives ten one-time
recovery codes. The password can be changed in Admin settings. If the password and MFA are both
lost, an operator with database access can reset both with `--reset --reset-mfa`. The legacy
`/admin` area and its separate login have been removed.

After the first Platform Owner exists, they can add other administrators in
**Admin settings → Administrators**: full name, email, phone number, role, and a temporary
password (12+ characters). The same screen changes roles, activates/deactivates accounts and
revokes sessions. New admins must sign in and enrol MFA before the console opens.

Seed or extend the starter catalogue (idempotent, skips existing names):

```powershell
pnpm catalog:seed
```

Admins manage the catalogue at `/platform-admin/catalogue`: add items in English and Swahili, choose a unit
(`pcs`, `kg`, `g`, `litre`, `ml`, `bag`, `box`), set search aliases, and retire items that shops
should no longer see. Retiring an item never changes a shop's existing items or credit history.

## Scheduled reminders and SMS

`GET /api/cron` (or `POST`) runs one bounded worker pass: it materialises due reminders into the
SMS queue, then delivers queued messages. Each pass handles at most 50 reminders and 50 messages,
retries a failed send three times with a five-minute backoff, and reclaims claims abandoned by a
crashed run. The endpoint authenticates with `CRON_SECRET` as a bearer token and is disabled
(HTTP 503) when that variable is unset.

```powershell
$headers = @{ Authorization = "Bearer $env:CRON_SECRET" }
Invoke-RestMethod -Headers $headers https://your-app.example/api/cron
```

Schedule it every few minutes with whatever scheduler you trust:

- **Vercel Cron** — add a `crons` entry for `/api/cron`; Vercel sends the bearer header
  automatically when `CRON_SECRET` exists in the project environment.
- **Supabase `pg_cron` + `pg_net`** — call the endpoint from the database on a schedule.
- **systemd timer or plain cron** — `curl` the endpoint with the bearer header.

With `SMS_PROVIDER=console` the worker records a `SENT` row and logs the message instead of
contacting a provider, which is the default for development. Live SMS is never sent until a real
provider adapter is configured.

### NextSMS (Tanzania)

Set `SMS_PROVIDER=nextsms`, `NEXTSMS_API_TOKEN` and `NEXTSMS_SENDER_ID`. The adapter calls the
NextSMS Messaging API v2 (`POST /api/sms/v2/text/single`) with a bearer token, sends from the
approved Sender ID, and stores the returned 64-bit `messageId` as a string so it keeps its exact
digits. Numbers are normalised to `255XXXXXXXXX`.

NextSMS answers HTTP 200 even when a recipient is refused, so the adapter reads
`messages[0].status.groupName`: `PENDING` counts as accepted, `REJECTED`/`FAILED` raises the
provider's reason (for example `REJECTED_SOURCE` when the Sender ID is not approved) and the worker
retries or marks the message `FAILED`. Delivery reports and callbacks are configured in the NextSMS
dashboard, not per request.

Use `NEXTSMS_BASE_URL` only for a sandbox or a proxy; the default is production.

## Production build

See [DEPLOYMENT.md](DEPLOYMENT.md) for the full server procedure (nginx, TLS, scheduler, NextSMS
webhook and the go-live checklist). The short version:

1. Set every required production environment variable.
2. Run `pnpm install --frozen-lockfile`.
3. Run `pnpm db:deploy`.
4. Run `pnpm build`.
5. Run `pnpm start` behind HTTPS, or `node .next/standalone/server.js` when `output: "standalone"`.

The public landing page is available at `/`. The authenticated application routes are intentionally protected by the application layout and will lead to sign-in until an account exists.

## Stage 2 database design

Every business-owned record has a `businessId`. Server-side finance helpers always scope a customer query to both `businessId` and `customerId`, and the Stage 2 migration also creates composite tenant/customer foreign keys so a transaction cannot be connected to another business's customer at database level.

The migrations enable row-level security on every application table and revoke access from Supabase's `anon` and `authenticated` roles. KREDOO uses its own server-side sessions and Prisma connection, so these tables deliberately have no browser Data API policies. Tenant authorization remains enforced by the server; the database connection must use a trusted server role that can access the tables. The financial-history trigger also uses a fixed search path.

The canonical financial tables are `CreditTransaction` and `Payment`. Amounts are positive whole TZS values; an outstanding balance is calculated as active credits minus active payments. Financial records are never deleted: corrections set the original record to `REVERSED` or `CANCELLED` with the actor, timestamp, and reason retained. A PostgreSQL trigger rejects updates to the amount, customer, date, reference, or other immutable financial fields. `AuditLog` adds a readable description plus structured before/after metadata.

The migration is additive. It keeps the original Stage 1 ledger tables as read-only history and backfills them into the canonical tables, so previously recorded financial data is preserved during the cutover.

Reusable server-only helpers are in `server/finance.ts`:

- `getCustomerBalance(customerId)`
- `getBusinessOutstandingBalance(businessId)`
- `getCustomerTransactionHistory(customerId)`

The public helpers derive or verify the signed-in tenant. Background work can use the explicitly named `...ForBusiness` variants only after it has established a trusted business scope.

## Development seed

`pnpm db:seed` is idempotent and never deletes or overwrites financial records. It creates one demo business, an owner, a staff account, four customers, credits, payments, an overdue reminder, an SMS job, and an audit event.

Run `pnpm db:verify` after seeding to confirm the tenant relationships and expected TZS 110,000 outstanding balance.

The approved Supabase development deployment is complete. See [Stage 2 verification](docs/stage-2-verification.md) for the applied migrations, demo balances, database checks, and remaining local-preview limitation.

See [Stage 3 verification](docs/stage-3-verification.md) for the deployed migration and verification results, and [Stage 3 testing](docs/stage-3-testing.md) for registration, login, logout, permission, unauthorized-route, and cross-business test instructions.

See [Stage 4 testing](docs/stage-4-testing.md) for customer creation, search, editing, profile, deactivation, balance, and tenant-isolation checks.

See [Stage 4 verification](docs/stage-4-verification.md) for the applied migration, preserved development data, automated checks, and Supabase security review.

Demo sign-in credentials (development only):

- `owner@kredoo.test` / `DemoPassword123!`
- `staff@kredoo.test` / `DemoPassword123!`

# kredoo
