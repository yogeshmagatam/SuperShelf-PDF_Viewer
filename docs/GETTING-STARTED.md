# Getting started: the working process from scratch

Three parts: **(A)** run SuperShelf on your computer, **(B)** the daily way of working, and **(C)** the order of steps to take it from nothing to a live,
paid product. [ARCHITECTURE.md](ARCHITECTURE.md) explains how the system is built; [COSTING.md](COSTING.md) what it costs.

## A. Run it on your computer (15 minutes)

You need **Node.js 22** (20.19 or newer works), **Git**, and optionally **Docker Desktop**.

```bash
git clone https://github.com/yogeshmagatam/SuperShelf-PDF_Viewer.git
cd SuperShelf-PDF_Viewer
npm run install:all     # root, server and client dependencies
npm run setup           # creates server/.env with a random secret and admin password
```

Open `server/.env` and set `ADMIN_EMAIL` (the password is already in the file). Then start the two halves in two terminals:

```bash
npm run server          # API on http://localhost:4000
```

```bash
npm run client          # dashboard on http://localhost:5173 (proxies /api to the server)
```

Sign in with the admin email and password. The dashboard starts empty: upload a PDF to begin. (For sample documents, set `SEED_DEMO_DATA=true` in `server/.env` before the first start.)

**No database or file store to install.** Without `DATABASE_URL`, the server uses an embedded PostgreSQL (PGlite, kept in `server/data`), and files go to
`server/data/uploads`. To run against the real thing, as production does:

```bash
docker compose up -d    # PostgreSQL 17, Redis 7 and MinIO (S3-compatible, versioned bucket)
```

then add `DATABASE_URL`, `REDIS_URL` and the `S3_*` values shown at the top of `docker-compose.yml` to `server/.env`. To run the production image
itself (the same one that is deployed), including its migration step:

```bash
docker compose --profile app up --build     # http://localhost:8080
```

### Check that everything works

```bash
npm test                # 140+ unit, API and security tests (a few seconds each file, no services needed)
npm run lint            # ESLint
npm run format:check    # Prettier
npm run build:client && npm run test:e2e    # browser test: upload, embed, read, lead capture
```

### Try the product end to end

1. Sign in, then **Documents, Upload**. Switch on the lead gate and a watermark.
2. Copy the document's ID from its card, put it in the embed code from [ONBOARDING.md](ONBOARDING.md#3-put-it-on-your-website), and paste it into `demo/index.html` or any web page.
3. Open the page, fill in the lead form (tick the consent box), and read a few pages.
4. Back in the dashboard: **Analytics** shows the session, **Leads Capture** shows the lead.
5. **Team** has members and the activity log. Plan, export and deletion have no dashboard page; they are API-only (see [data-requests.md](runbooks/data-requests.md)).

### Where things are

| You want to change | Look in |
| --- | --- |
| An API endpoint | `server/routes/` (HTTP), `server/services/` or `server/billing/` (logic), `server/repos/` (database) |
| The database | `server/db/schema.js`, then `cd server && npm run db:generate` to create a migration |
| The dashboard or viewer | `client/src/components/` |
| The embed SDK | `sdk/supershelf.js` |
| Plans and limits | `server/billing/plans.js` (and the matching prices in Stripe or Razorpay) |
| Legal texts | `legal/*.md` (served at `/legal`) |
| All settings | `server/config.js`, documented in `server/.env.example` |
| Deployment | `Dockerfile`, `docker-compose.yml`, `render.production.yaml`, `.github/workflows/` |
| Alerts and dashboards | `ops/` |

## B. The daily workflow

```mermaid
flowchart LR
  a[Branch from main] --> b[Code and tests locally]
  b --> c[Open a pull request]
  c --> d{CI passes?<br/>lint, tests, build,<br/>E2E, audit, image boots}
  d -- no --> b
  d -- yes --> e[Review and merge to main]
  e --> f[Image built, deployed to STAGING<br/>migrations run first]
  f --> g[Check staging]
  g --> h[Tag vX.Y.Z on main]
  h --> i[Same image promoted to PRODUCTION<br/>migrations run first, health checked]
```

1. **Branch:** `git checkout -b feature/short-name`. One idea per branch.
2. **Test as you go:** `npm test` (add a test for new behaviour; tests live in `tests/`), `npm run lint:fix`, `npm run format`.
3. **Pull request:** CI runs lint, format, tests on Node 22 and 24, the client build, the browser test, `npm audit`, and builds and boots the Docker image against Postgres and Redis.
4. **Merge to `main`:** staging deploys automatically. Open the staging site and try your change.
5. **Release:** `git tag v1.4.0 && git push origin v1.4.0`. Production deploys the image that staging already ran, so what you tested is what ships. Add required reviewers to the `production` environment in GitHub to
   force an approval.
6. **Roll back** by re-running the previous tag's deploy; see [runbooks/incident-response.md](runbooks/incident-response.md#bad-release).

**Database changes:** edit `schema.js`, run `npm run db:generate` in `server/`, commit the new SQL file. Make migrations **backwards compatible** (add first, remove in a later release), because the old
code keeps running while the migration runs.

**Secrets:** never commit them. Local ones are in `server/.env` (git-ignored); hosted ones are in the host's environment groups; rotation is in
[runbooks/rotating-secrets.md](runbooks/rotating-secrets.md).

## C. From nothing to a live, paid product

Do these in order. Times assume no surprises.

| # | Step | Where | Time |
| --- | --- | --- | --- |
| 1 | **Register the domain** (about $10 a year) and put its DNS on Cloudflare | Cloudflare Registrar | 30 min |
| 2 | **Create accounts:** GitHub (this repository), Render (or AWS), Cloudflare R2, Sentry, Grafana Cloud, an uptime monitor, Stripe and/or Razorpay | each site | 2 hours |
| 3 | **Fill in the placeholders:** `OWNER` in `render.production.yaml`, the GitHub environments `staging` and `production` with their secrets | repo, GitHub | 1 hour |
| 4 | **Deploy staging:** merge to `main`, create the Render Blueprint, add the custom domains | [DEPLOYMENT.md](DEPLOYMENT.md) | 2 hours |
| 5 | **Set up monitoring:** Sentry DSNs, uptime checks, Grafana dashboard and alerts | [MONITORING.md](MONITORING.md) | 3 hours |
| 6 | **Set up billing on staging:** Stripe test mode (or Razorpay test mode), create three prices, add the webhook, buy a plan with a test card | [LAUNCH-CHECKLIST.md](LAUNCH-CHECKLIST.md#billing) | 3 hours |
| 7 | **Legal:** fill in the company details, have a lawyer review `legal/`, then set `LEGAL_REVIEWED=true` | [legal/README.md](../legal/README.md) | days to weeks (lawyer) |
| 8 | **Test:** load test on staging, ZAP scan, fix what they find | [LOAD-TESTING.md](LOAD-TESTING.md), [security/ZAP-AND-PENTEST.md](security/ZAP-AND-PENTEST.md) | 1 to 2 days |
| 9 | **Prove recovery:** run a backup and restore drill | [runbooks/restoring-backups.md](runbooks/restoring-backups.md) | 2 hours |
| 10 | **Deploy production:** tag `v1.0.0`; create the live Stripe or Razorpay products and the webhook; keep `SELF_SIGNUP_ENABLED=false` | [DEPLOYMENT.md](DEPLOYMENT.md) | 3 hours |
| 11 | **Go through the checklist** and get the sign-offs | [LAUNCH-CHECKLIST.md](LAUNCH-CHECKLIST.md) | 1 day |
| 12 | **Launch:** set `SELF_SIGNUP_ENABLED=true`, announce, watch the dashboard for the first day | | |

Customer-facing instructions are in [ONBOARDING.md](ONBOARDING.md).

## D. Operating it after launch

| When | Do |
| --- | --- |
| Every day (5 min) | Glance at the dashboard (errors, latency) and Sentry's new issues |
| Every week | Read the ZAP report, review Dependabot pull requests, check the backup and restore-test runs are green |
| When someone asks for their data | [runbooks/data-requests.md](runbooks/data-requests.md) (30 days at most under GDPR; sooner is better) |
| When something breaks | [runbooks/incident-response.md](runbooks/incident-response.md) |
| Every quarter | Restore drill, rotate the 90-day secrets, review costs ([COSTING.md](COSTING.md)) and alert thresholds |
| Every year | External penetration test, review of the legal texts and sub-processor list, rotate long-lived keys |
