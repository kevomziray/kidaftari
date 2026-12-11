# Deploying KIDAFTARI to https://kidaftari.avast.co.tz

The app is a Next.js 15 server application with a PostgreSQL database (Supabase) and a background
worker triggered over HTTP. It needs a long-running Node process — static hosting or plain PHP
hosting will not run it.

## 1. Server requirements

- Node.js 22 LTS (Node 20.19+ also works; avoid odd-numbered releases)
- pnpm 11 (`corepack enable` then `corepack prepare pnpm@11.19.0 --activate`)
- A reverse proxy that terminates TLS (nginx, Caddy) in front of the Node process
- Outbound HTTPS access to Supabase and `messaging-service.co.tz`

## 2. Production environment

Create `.env` on the server — never commit it:

```env
DATABASE_URL="postgresql://postgres.<ref>:<password>@aws-0-eu-west-1.pooler.supabase.com:5432/postgres?sslmode=require"
AUTH_SECRET="<at least 32 random characters>"
CRON_SECRET="<at least 32 random characters>"
APP_ORIGIN="https://kidaftari.avast.co.tz"
SMS_PROVIDER="nextsms"
SMS_SENDER_ID="MICHANGO"
NEXTSMS_API_TOKEN="<NextSMS API key>"
NEXTSMS_SENDER_ID="MICHANGO"
NEXTSMS_CALLBACK_TOKEN="<the Verify Token you paste into NextSMS>"
NODE_ENV="production"
```

`APP_ORIGIN` must contain the exact public origin: the CSRF check rejects form posts from any other
host, including `www.` variants and bare IPs.

Generate secrets with:

```bash
openssl rand -base64 32
```

## 3. Build and run

```bash
pnpm install --frozen-lockfile
pnpm db:deploy          # applies committed migrations; run before starting the new build
pnpm build
```

Then run the server:

```bash
PORT=3000 HOSTNAME=127.0.0.1 pnpm start
```

Or, for a self-contained bundle that does not need `node_modules` at runtime, build with
`NEXT_STANDALONE=1 pnpm build` and run `node .next/standalone/server.js` (copy `.next/static` and
`public/` next to it). The standalone tracer cannot run on Windows, so build it on the Linux server.

Keep `pnpm db:deploy` in the release process, before restarting the process. Never edit a migration
that has already been applied; add a new one.

## 4. nginx and TLS

```nginx
server {
    listen 443 ssl http2;
    server_name kidaftari.avast.co.tz;

    ssl_certificate     /etc/letsencrypt/live/kidaftari.avast.co.tz/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/kidaftari.avast.co.tz/privkey.pem;

    client_max_body_size 2m;

    location / {
        proxy_pass         http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header   Host              $host;
        proxy_set_header   X-Real-IP         $remote_addr;
        proxy_set_header   X-Forwarded-For   $proxy_add_x_forwarded_for;
        proxy_set_header   X-Forwarded-Proto https;
        proxy_read_timeout 60s;
    }
}

server {
    listen 80;
    server_name kidaftari.avast.co.tz;
    return 301 https://$host$request_uri;
}
```

Session cookies are marked `Secure` when `NODE_ENV=production`, so HTTPS is mandatory — without it,
sign-in will appear to succeed and then bounce back to `/login`.

## 5. Scheduler

Queued reminders and SMS only move when something calls the worker. Run it every five minutes:

```cron
*/5 * * * * curl -fsS -X POST -H "Authorization: Bearer $CRON_SECRET" \
  https://kidaftari.avast.co.tz/api/cron >/dev/null
```

The endpoint returns `{"ok":true,"queued":…,"sent":…,"failed":…}` and refuses to run without the
secret.

## 6. NextSMS delivery callbacks

In the NextSMS dashboard: **Customer Profile → Customization → Webhooks**.

- Delivery Callback URL: `https://kidaftari.avast.co.tz/api/sms/callback`
- Verify Token: the same value as `NEXTSMS_CALLBACK_TOKEN`

The endpoint verifies the token in constant time and moves each message from `SENT` to `DELIVERED`
or `FAILED`, which is what the Delivery column on `/reminders` reads.

## 7. Health and monitoring

`GET /api/health` returns `200 {"status":"ok","database":"up"}` or `503` when the database is
unreachable. Point the host's monitor at it.

## 8. Backups

Supabase's point-in-time recovery is the primary safety net; confirm it is enabled on the project.
Migrations are additive and never touch existing rows, so a restore is only needed for accidental
data loss.

## 9. First-deploy checklist

- [ ] DNS for `kidaftari.avast.co.tz` points at the server
- [ ] `.env` present with real values; `APP_ORIGIN` matches the public origin exactly
- [ ] `pnpm db:deploy` succeeded and `pnpm db:verify` is not required against production data
- [ ] `pnpm build` succeeded on the server
- [ ] `https://kidaftari.avast.co.tz/api/health` returns `ok`
- [ ] Sign-in works and the cookie is `Secure`
- [ ] Cron calls `/api/cron` and returns `ok`
- [ ] NextSMS webhook configured; a test send reaches `DELIVERED`
- [ ] `SMS_PROVIDER=console` if you are not ready to spend money on sends yet
