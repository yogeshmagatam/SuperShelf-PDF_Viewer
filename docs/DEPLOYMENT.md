# Deploying SuperShelf

One Docker image serves the API, the dashboard (`client/dist`) and the embed SDK. It holds no
secrets or environment-specific settings, so the image tested on staging is the image that
runs in production. Everything else comes from environment variables
(`server/.env.example` lists them all).

| | Development | Staging | Production |
| --- | --- | --- | --- |
| Runs on | your machine (`docker compose`) | Render | Render |
| Deployed by | you | every merge to `main` that passes CI | a `vX.Y.Z` tag on `main` |
| Database | compose Postgres, or embedded PGlite | `supershelf-staging-db` | `supershelf-production-db` |
| Redis | compose Redis (optional) | `supershelf-staging-redis` | `supershelf-production-redis` |
| Files | local disk or compose MinIO | R2 `supershelf-staging` | R2 `supershelf-production` |
| Secrets | `server/.env` | env group `supershelf-staging-secrets` | env group `supershelf-production-secrets` |
| Domains | `localhost` | `app.staging.`, `api.staging.`, `cdn.staging.` | `app.`, `api.`, `cdn.` |

Each environment has its own database, Redis, bucket, R2 token and `SUPERSHELF_SECRET_KEY`.
Never copy production secrets into staging.

## Local development

```bash
docker compose up -d
```

Starts Postgres 17, Redis 7 and MinIO (an S3-compatible store with a versioned `supershelf`
bucket). Point `server/.env` at them (values are at the top of `docker-compose.yml`) and run
`npm run server`. Without `DATABASE_URL` the server still falls back to embedded PGlite, so
compose is optional for day-to-day work.

To run the production image locally against those services, including the migration release
step:

```bash
docker compose --profile app up --build
```

The app is then on http://localhost:8080.

## The image

`Dockerfile` has three stages: build the client with Vite, install the server's production
dependencies, then a `node:22-alpine` runtime that runs as the `node` user under `tini` (so
`SIGTERM` reaches the graceful shutdown). It also contains `pg_dump`/`pg_restore` for the backup
jobs. `GIT_SHA` is baked in as `RELEASE` and reported by `/api/health`, which is how deploys
confirm the new version is live.

CI builds the image on every pull request, checks that an instance refuses an unmigrated
database, runs the migration step, and boots it against Postgres and Redis until `/api/health`
is `ok`.

## Migrations are a release step

Production and staging set `MIGRATE_ON_START=false`. Each deploy runs
`node scripts/migrate.js` once in the new image (Render's pre-deploy command) before any new
instance takes traffic:

- If the migration fails, the deploy stops and the previous release keeps serving.
- Several instances never race to migrate the same database.
- An instance that starts on a database behind its code exits with
  `Database has N pending migration(s)`, so a skipped step cannot go unnoticed.

The old release keeps running while the migration runs and until the new instances are healthy,
so migrations must be backwards compatible with the code one release back: add columns and
tables first, and drop or rename them in a later release, once no running code uses them.

## CI/CD

| Workflow | Trigger | Does |
| --- | --- | --- |
| `ci.yml` | every PR and push to `main` | lint, tests, client build, E2E, audit, image build and boot |
| `deploy-staging.yml` | CI passes on a push to `main` | builds `ghcr.io/<owner>/supershelf:sha-<sha>` and `:staging`, deploys staging |
| `deploy-production.yml` | tag `v*.*.*` | checks the tag is on `main`, retags that commit's image as `:vX.Y.Z` and `:production`, deploys production |
| `_deploy.yml` | called by the two above | calls the Render deploy hooks with the image digest, waits until `/api/health` reports the new release, purges the SDK from Cloudflare |

Releasing to production:

```bash
git checkout main && git pull
git tag v1.4.0
git push origin v1.4.0
```

The tagged commit must already have been deployed to staging (its image must exist). Add
required reviewers to the `production` environment in GitHub to make each release wait for an
approval.

Rolling back: re-run the production workflow for the previous tag (Actions, then the run, then
"Re-run all jobs"), or use Render's rollback button. A rollback does not undo migrations, which is
another reason to keep them backwards compatible.

### GitHub settings

Create two environments, `staging` and `production` (Settings, Environments), each with:

| Name | Kind | Value |
| --- | --- | --- |
| `RENDER_DEPLOY_HOOKS` | secret | deploy hook URLs of that environment's web service and cron jobs, space separated |
| `PUBLIC_URL` | variable | `https://app.supershelf.example` (or the staging host) |
| `CDN_URL` | variable | `https://cdn.supershelf.example` (optional) |
| `CLOUDFLARE_ZONE_ID` | variable | optional, enables the SDK purge |
| `CLOUDFLARE_API_TOKEN` | secret | optional, a token with only Zone, Cache Purge |

## Launch settings

Sign-up, legal pages, billing and retention are configured with environment variables (all listed in `server/.env.example`; `render.production.yaml` has the placeholders):

| Setting | Staging | Production |
| --- | --- | --- |
| `SELF_SIGNUP_ENABLED` | `true` | `false` until launch day, then `true` ([LAUNCH-CHECKLIST.md](LAUNCH-CHECKLIST.md)) |
| `LEGAL_*`, `LEGAL_REVIEWED` | same group `supershelf-legal` | the production server refuses to start with sign-up on and no `LEGAL_COMPANY_NAME` |
| `BILLING_PROVIDER` and its keys | Stripe or Razorpay **test** mode | **live** mode keys only here |
| `APP_URL` | the staging app URL | the production app URL (used for payment redirects) |
| Billing webhook URL (set in the provider) | `https://app.staging.…/api/v1/billing/webhooks/stripe` | `https://app.…/api/v1/billing/webhooks/stripe` (or `razorpay`) |

The new migrations (plans, consent, erasure log) run in the release step like any other. Organizations that exist when billing is first deployed are placed on the `internal` plan
(no limits), so the operator's own account is never throttled.

## Hosting on Render (current setup)

`render.production.yaml` is a Blueprint for both hosted environments (paid plans). The root
`render.yaml` is the free-tier setup (next section), so Render opens that one by default.

1. Replace `OWNER` in `render.production.yaml` with the GitHub owner, lowercase.
2. Push a first image: merge to `main` (or run "Deploy staging" by hand). Its deploy step fails
   the first time, because the services do not exist yet.
3. In Render, add a registry credential named `ghcr`: a GitHub token with `read:packages`.
4. New, then Blueprint, pick this repository and set **Blueprint Path** to
   `render.production.yaml`. Fill in the `sync: false` values when prompted
   (admin, R2 endpoint and keys, production `FRAME_ANCESTORS`).
5. Copy each service's deploy hook (Settings, Deploy Hook) into the GitHub environment secrets.
6. Add the custom domains to the web services (next section).

Production runs two instances. Rate limits are shared through Redis, background jobs are claimed
with `FOR UPDATE SKIP LOCKED`, and files live in R2, so any number of instances is safe.

## Free tier on Render

`render.yaml` runs the API on Render's free plan: one Docker web service
(`supershelf-pdf-api`) and a free Postgres, both in Singapore. The dashboard stays on Vercel.

- **Limits.** The service sleeps after 15 idle minutes (the next request takes about a minute),
  and the free database is deleted 30 days after it is created. Change `plan` in the file (and
  export the data first) before relying on it.
- **Storage.** Production refuses local disk, so PDFs go to Backblaze B2 (S3-compatible, 10 GB
  free, no card needed to start). In B2: create a **private** bucket (the name must be unique
  across B2, for example `supershelf-<something>`), note its S3 endpoint
  (`s3.<region>.backblazeb2.com`), and create an application key limited to that bucket with
  Read and Write access. B2 shows the key once. `S3_FORCE_PATH_STYLE=true` and the two
  `AWS_*_CHECKSUM_*=WHEN_REQUIRED` settings keep the AWS SDK compatible with B2.
- **Create it.** Render, New, Blueprint, pick this repository and the `main` branch, Blueprint
  path `render.yaml`. Render links the database and generates `SUPERSHELF_SECRET_KEY` and
  `METRICS_TOKEN`; it asks for `ADMIN_EMAIL`, `ADMIN_PASSWORD` (12+ characters), `S3_BUCKET`,
  `S3_ENDPOINT` (with `https://`), `S3_REGION` (the `<region>` part of the endpoint, for example
  `us-east-005`), `S3_ACCESS_KEY_ID` (the key's keyID) and `S3_SECRET_ACCESS_KEY` (the key).
- **Migrations** run when the server starts (`MIGRATE_ON_START=true`), because free services
  have no pre-deploy step. Pushes to `main` redeploy it automatically.
- **Check.** `https://supershelf-pdf-api.onrender.com/api/health` answers directly, and
  `https://super-shelf-pdf-viewer.vercel.app/api/health` answers through Vercel. If Render gives
  the service another address, update every rewrite in `client/vercel.json`.

## Dashboard on Vercel, API on Render (optional)

Vercel can host the dashboard while Render keeps running the server. Vercel only serves static
files: it cannot run the API, the background jobs or the database, so Render stays required.
`client/vercel.json` serves the built dashboard and forwards everything the server owns
(`/api`, `/sdk`, `/legal`, `/demo`, `/runtime-config.js`) to Render. The browser only ever talks
to the Vercel domain, so the session cookie stays first-party and no CORS is involved.

1. **Render URL.** `client/vercel.json` forwards to `https://supershelf-pdf-api.onrender.com` (the free-tier service in `render.yaml`).
   If the Render service has another URL (or a custom domain such as `api.`), replace it in every
   rewrite there.
2. **Vercel project.** Import the repository and set **Root Directory** to `client`. Framework,
   install (`npm ci`), build and output (`dist`) come from `vercel.json`, which also turns off
   Vercel's own Git builds (`git.deploymentEnabled: false`): pushes no longer build every branch,
   Dependabot's included. Deploys come from GitHub Actions instead (next step).
   **Automatic deploys.** `.github/workflows/deploy-vercel.yml` deploys to production every time CI
   passes on `main`, and can be run by hand (Actions, Deploy Vercel, Run workflow). It needs these
   repository settings (GitHub, Settings, Secrets and variables, Actions):
   - secret `VERCEL_TOKEN`: create one in Vercel under Account Settings, Tokens, scoped to the team.
   - secrets `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID`: run `npx vercel link` in the repository root
     and copy `orgId` and `projectId` from `.vercel/project.json` (do not commit that folder), or
     read them in Vercel under Team Settings and Project Settings, General.
   - variable `VERCEL_PRODUCTION_URL` (optional): the live domain. After each deploy the workflow
     loads the dashboard and `/api/health` through it, and fails if either does not answer.
3. **Render settings** for the web service, with your Vercel domain (for example
   `https://supershelf.vercel.app`, or your custom domain):
   - `APP_URL`: the Vercel domain. Billing return links and the legal pages use it.
   - `CORS_ORIGINS`: include the Vercel domain. Through the proxy the server sees Render's host,
     so without this every signed-in change (upload, settings, team) is refused as "Cross-site
     request blocked".
   - `TRUST_PROXY=2` (Vercel, then Render's load balancer), as already set in `render.production.yaml`, so rate
     limits and the activity log see each visitor's IP instead of Vercel's.
4. **Check after the first deploy**: sign in, upload a large PDF, open the Activity log and confirm
   it shows your own IP, and open `/legal/privacy` and `/api/docs`. Vercel limits the size and
   duration of proxied requests; if large uploads or the full data export fail through Vercel, point
   integrations and those calls at the Render URL (or an `api.` domain) directly.

## Cloudflare: domains, TLS, CDN and WAF

The zone (say `supershelf.example`) is on Cloudflare, and every record is proxied (orange cloud).

| Host | Points at | Serves |
| --- | --- | --- |
| `app.` | production web service | the dashboard, and `/api` for it on the same origin (no CORS, cookies stay first-party) |
| `api.` | production web service | the public API for integrations and server SDKs |
| `cdn.` | production web service | `/sdk/supershelf.js` for partner sites, cached at the edge |

Staging uses the same pattern under `staging.`. On Render, add `app.` and `api.` as custom
domains of the web service. `cdn.` is a proxied CNAME to the same origin.

Settings:

- **TLS**: SSL mode *Full (strict)*, *Always Use HTTPS*, minimum TLS 1.2, HSTS on once
  everything works.
- **Cache rules**: on `cdn.`, cache everything under `/sdk/*` with an edge TTL of 1 day (deploys
  purge it). On `app.`, the default (respect origin headers) is right: the server sends
  `immutable` for fingerprinted `/assets/*` and `no-cache` for `index.html`. Bypass the cache for
  `/api/*` on every host.
- **WAF**: turn on the Cloudflare managed ruleset and the OWASP core ruleset (log mode first,
  then block). Add a rate-limiting rule for `/api/v1/auth/*`, on top of the app's own limits.
  On `cdn.`, block everything but `GET` and `HEAD` to `/sdk/*`.
- **Origin lock-down**: Render cannot restrict inbound IPs, so the `*.onrender.com` hostname stays
  reachable. On AWS, allow only Cloudflare's IP ranges on the load balancer.
- **Reader locations**: `GEO_HEADERS=cloudflare`, and turn on Rules, Settings, Managed Transforms, *Add visitor location
  headers* for the city (the country works without it). Behind Vercel use `GEO_HEADERS=vercel`. Only name the edge readers
  really reach: anyone can send these headers.
- **Proxies**: `TRUST_PROXY=2` (Cloudflare, then Render's load balancer), so rate limits and audit
  logs see the real client IP.

## Storage: Cloudflare R2

Create the buckets `supershelf-staging`, `supershelf-production` and `supershelf-backups`, and
one R2 API token per bucket, each limited to Object Read & Write on that bucket only. Set
`S3_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com`, `S3_REGION=auto`.

### Storage bucket protection (versioning)

`npm run storage:versioning` (in `server/`) turns on object versioning for the documents bucket
and keeps old and deleted versions for 30 days (`NONCURRENT_DAYS`). It works on AWS S3, MinIO
and Backblaze B2; `--check` only reports.

**R2 does not support S3 object versioning** (the script says so and exits with code 2). On R2:

- Turn on R2 **Bucket Locks** for the production bucket with a retention period (for example
  30 days), so objects cannot be deleted or overwritten during that window.
- Back up the bucket nightly to a different account or provider (for example with `rclone sync
  --backup-dir`), or move document storage to S3 when versioning becomes a hard requirement.

The app never overwrites a stored file (every upload gets a new key), so the remaining risk is
deletion.

## Database backups

Two layers:

1. **Render's managed backups**: daily snapshots and point-in-time recovery on paid Postgres
   plans. Use these for "restore to 10 minutes ago".
2. **Our own logical backups**: the `supershelf-*-backup` cron jobs run `scripts/backup.js` daily.
   It runs `pg_dump --format=custom` and uploads to
   `s3://supershelf-backups/postgres/<env>/YYYY/MM/DD/`. These are outside Render, so they
   survive losing the Render account or database. Add a lifecycle rule to the backup bucket that
   deletes objects after 35 days.

A failed backup exits non-zero (Render shows the failed run) and posts to
`BACKUP_ALERT_WEBHOOK_URL` if it is set (any Slack-compatible incoming webhook).

### Tested restore

`supershelf-production-restore-test` runs every Monday. It takes the newest production dump,
fails if that dump is more than 36 hours old, restores it into the scratch database
`supershelf-restore-test-db` with `pg_restore --exit-on-error`, and checks that the schema is at
the current migration and that organizations, users and documents are present. A failure alerts
the same way as a failed backup. Its log shows how long the restore took, which is your restore
time for planning.

### Restoring a backup for real

1. Put the app in maintenance mode (scale the web service to 0 instances) so nothing writes.
2. Create a new Postgres database in Render. Do not restore over the damaged one, so you can go
   back.
3. Download the dump you want from `supershelf-backups` and restore it:

   ```bash
   pg_restore --no-owner --no-privileges --exit-on-error --dbname "$NEW_DATABASE_URL" supershelf-<stamp>.dump
   ```

4. Point the service's `DATABASE_URL` at the new database, scale back up, and check
   `/api/health` and a few documents.
5. Uploaded files are not in the dump. Files uploaded after the dump was taken have no rows,
   and their objects are simply unused.

## Larger scale: AWS

The image runs unchanged on AWS. The mapping:

| Render | AWS |
| --- | --- |
| web service | ECS Fargate service behind an ALB (2+ tasks, multiple availability zones) |
| pre-deploy command | `aws ecs run-task` with command `node scripts/migrate.js`, waited on before `aws ecs update-service` |
| Postgres | RDS for PostgreSQL 17, Multi-AZ, automated backups and PITR |
| Key Value | ElastiCache for Redis (or Valkey) |
| R2 | S3 with versioning (`npm run storage:versioning`) and lifecycle rules |
| cron jobs | EventBridge Scheduler running ECS tasks |
| Cloudflare in front | the same, or CloudFront + AWS WAF |
| env groups | Secrets Manager or SSM Parameter Store, referenced from the task definition |
| GHCR | ECR (or keep GHCR with a pull credential) |

In `_deploy.yml`, the deploy-hook step becomes: register a new task definition revision with
the image digest, run the migration task and wait for it to succeed, then update the service and
`aws ecs wait services-stable`. The health check and CDN purge steps stay the same. Use GitHub
OIDC to assume a deploy role, not long-lived AWS keys.
