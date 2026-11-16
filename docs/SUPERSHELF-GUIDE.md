# SuperShelf: the complete guide

One document that covers the whole project: what it is, how to run it from scratch, how it is built, where it is going, and what it costs
(AWS and the domain). It summarizes the detailed documents and links to them when you need more.

| Part | Question it answers |
| --- | --- |
| [1. The project](#1-the-project) | What is SuperShelf and who uses it? |
| [2. Working process from scratch](#2-working-process-from-scratch) | How do I run it, change it, ship it and launch it? |
| [3. System architecture](#3-system-architecture) | How is it built and how does a request flow? |
| [4. Future implementations](#4-future-implementations) | What gets built next, and in what order? |
| [5. Costing: AWS server and domain](#5-costing-aws-server-and-domain) | What will it cost per month and per year? |
| [6. Where to go next](#6-where-to-go-next) | Which detailed document do I open? |

> **Status of the facts here.** Architecture and process describe the code in this repository. Prices were checked in November 2026 against public
> pricing pages and aggregators, are **US East (N. Virginia)** for AWS, and are good to about ±25%. Rupee figures assume **₹90 per US$**.
> Mumbai-region AWS rates, Render's current plan prices, `.in` domain prices and payment-provider fees are **not verified**. Confirm them before you commit money.
> The legal texts are templates and **must be reviewed by a lawyer** before launch.

---

## 1. The project

SuperShelf is a **multi-tenant SaaS for sharing PDFs securely**. A customer (an *organization*) uploads PDFs, embeds a protected viewer on its own
website, sees how readers use each document, and can ask readers for their contact details before they continue (a *lead gate*).

| Who | What they do |
| --- | --- |
| **Customer admin** | signs up, uploads documents, sets protections, reads analytics and leads, manages team and billing |
| **Customer's backend** | calls the API with an API key to mint short-lived viewing tokens |
| **Reader** | opens a document on the customer's site, may fill in the lead form; never has an account |
| **Operator** (you) | deploys, monitors, handles incidents and data requests |

**Features:** protected viewer (PDF drawn to a canvas, watermark, download/print control, allowed domains), embed SDK, lead capture with recorded consent,
analytics (pages, time, searches), signed webhooks, teams and roles, API keys, activity log, plans and billing (Stripe or Razorpay), organization data
export and deletion, retention limits, legal pages (Terms, Privacy Policy, DPA, sub-processors).

**Technology:** Node.js 22 and Express 4 · React 18, Vite, Tailwind, PDF.js · PostgreSQL 17 through Drizzle ORM (embedded PGlite for development) ·
S3-compatible object storage (local disk, AWS S3, Cloudflare R2, MinIO) · Redis for shared rate limits · a Postgres-backed job queue · one Docker image ·
Sentry, Prometheus metrics, Grafana · GitHub Actions.

**Design principles:** private by default; every record belongs to an organization and every query is scoped to it; secrets only in the environment;
one image for every environment; everything that can fail is observable.

---

## 2. Working process from scratch

### 2.1 Run it on your computer (15 minutes)

You need **Node.js 22** (20.19 or newer works), **Git**, and optionally **Docker Desktop**.

```bash
git clone https://github.com/yogeshmagatam/SuperShelf-PDF_Viewer.git
cd SuperShelf-PDF_Viewer
npm run install:all     # root, server and client dependencies
npm run setup           # creates server/.env with a random secret and admin password
```

Open `server/.env` and set `ADMIN_EMAIL`. Then, in two terminals:

```bash
npm run server          # API on http://localhost:4000
```

```bash
npm run client          # dashboard on http://localhost:5173
```

Sign in with the admin email and the password from `server/.env`. Demo documents are created for you.

Without `DATABASE_URL` the server uses an embedded PostgreSQL (PGlite, in `server/data`) and stores files on disk, so there is nothing else to install.
To run against the real services, as production does:

```bash
docker compose up -d                        # PostgreSQL 17, Redis 7, MinIO (S3, versioned)
docker compose --profile app up --build     # the production image itself, on http://localhost:8080
```

Check that everything works:

```bash
npm test                                    # 140+ unit, API and security tests
npm run lint && npm run format:check
npm run build:client && npm run test:e2e    # browser test: upload, embed, read, lead capture
```

Try the product end to end: upload a document (turn on the lead gate and a watermark), take its ID and the embed code from [ONBOARDING.md](ONBOARDING.md#3-put-it-on-your-website) into `demo/index.html`,
open it, fill in the lead form (tick consent), read a few pages, then look at **Analytics** and **Leads Capture** in the dashboard.

### 2.2 Where things are

| You want to change | Look in |
| --- | --- |
| An API endpoint | `server/routes/` (HTTP), `server/services/` or `server/billing/` (logic), `server/repos/` (database) |
| The database | `server/db/schema.js`, then `cd server && npm run db:generate` |
| The dashboard or viewer | `client/src/components/` |
| The embed SDK | `sdk/supershelf.js` |
| Plans and limits | `server/billing/plans.js` (and the matching prices at Stripe or Razorpay) |
| Legal texts | `legal/*.md` (served at `/legal`) |
| Settings | `server/config.js`, documented in `server/.env.example` |
| Deployment | `Dockerfile`, `docker-compose.yml`, `render.production.yaml`, `.github/workflows/` |
| Alerts and dashboards | `ops/` |

### 2.3 The daily workflow

```mermaid
flowchart LR
  a[Branch from main] --> b[Code and test locally]
  b --> c[Open a pull request]
  c --> d{CI passes?<br/>lint, tests, build,<br/>E2E, audit, image boots}
  d -- no --> b
  d -- yes --> e[Review and merge to main]
  e --> f[Image built, deployed to STAGING<br/>migrations run first]
  f --> g[Check staging]
  g --> h[Tag vX.Y.Z]
  h --> i[Same image promoted to PRODUCTION<br/>migrations first, health checked]
```

1. **Branch** with `git checkout -b feature/short-name`. One idea per branch.
2. **Test as you go:** `npm test` (add a test for new behaviour), `npm run lint:fix`, `npm run format`.
3. **Pull request:** CI runs lint, format, tests on Node 22 and 24, the client build, the browser test, `npm audit`, and builds and boots the Docker image against Postgres and Redis.
4. **Merge to `main`:** staging deploys automatically; try your change there.
5. **Release:** `git tag v1.4.0 && git push origin v1.4.0`. Production deploys the image staging already ran. Add required reviewers to the GitHub `production` environment to force an approval.
6. **Roll back** by re-running the previous tag's deploy ([runbook](runbooks/incident-response.md#bad-release)).

Database changes: edit `schema.js`, run `npm run db:generate` in `server/`, commit the SQL. Keep migrations backwards compatible (add first, remove in a later release),
because the old code keeps running while the migration runs. Never commit secrets; rotation is in [runbooks/rotating-secrets.md](runbooks/rotating-secrets.md).

### 2.4 From nothing to a live, paid product

Do these in order. Times assume no surprises.

| # | Step | Where | Time |
| --- | --- | --- | --- |
| 1 | **Register the domain** (about $10 a year) and put its DNS on Cloudflare | Cloudflare Registrar | 30 min |
| 2 | **Create accounts:** GitHub, Render (or AWS), Cloudflare R2, Sentry, Grafana Cloud, an uptime monitor, Stripe and/or Razorpay | each site | 2 h |
| 3 | **Fill in the placeholders:** `OWNER` in `render.production.yaml`; GitHub environments `staging` and `production` with secrets | repo, GitHub | 1 h |
| 4 | **Deploy staging:** merge to `main`, create the Render Blueprint, add custom domains | [DEPLOYMENT.md](DEPLOYMENT.md) | 2 h |
| 5 | **Monitoring:** Sentry DSNs, uptime checks, Grafana dashboard and alerts | [MONITORING.md](MONITORING.md) | 3 h |
| 6 | **Billing on staging:** test mode, three prices, the webhook, buy a plan with a test card | [LAUNCH-CHECKLIST.md](LAUNCH-CHECKLIST.md#billing) | 3 h |
| 7 | **Legal:** company details, lawyer review of `legal/`, then `LEGAL_REVIEWED=true` | [legal/README.md](../legal/README.md) | days to weeks |
| 8 | **Test:** k6 load test and ZAP scan on staging; fix what they find | [LOAD-TESTING.md](LOAD-TESTING.md), [ZAP-AND-PENTEST.md](security/ZAP-AND-PENTEST.md) | 1 to 2 days |
| 9 | **Prove recovery:** backup and restore drill | [restoring-backups.md](runbooks/restoring-backups.md) | 2 h |
| 10 | **Deploy production:** tag `v1.0.0`; live billing products and webhook; keep `SELF_SIGNUP_ENABLED=false` | [DEPLOYMENT.md](DEPLOYMENT.md) | 3 h |
| 11 | **Launch checklist** and sign-offs | [LAUNCH-CHECKLIST.md](LAUNCH-CHECKLIST.md) | 1 day |
| 12 | **Launch:** set `SELF_SIGNUP_ENABLED=true`, announce, watch the dashboard for a day | | |

### 2.5 Operating it after launch

| When | Do |
| --- | --- |
| Every day (5 min) | Glance at the dashboard (errors, latency) and Sentry's new issues |
| Every week | Read the ZAP report, review Dependabot pull requests, check backup and restore-test runs are green |
| Someone asks for their data | [runbooks/data-requests.md](runbooks/data-requests.md) (30 days at most under the GDPR; our target is 7) |
| Something breaks | [runbooks/incident-response.md](runbooks/incident-response.md) |
| Every quarter | Restore drill, rotate 90-day secrets, review costs and alert thresholds |
| Every year | External penetration test, review of legal texts and sub-processors, rotate long-lived keys |

---

## 3. System architecture

### 3.1 Context

```mermaid
flowchart LR
  reader([Reader])
  admin([Customer admin])
  backend([Customer's backend])
  site[Customer's website]
  ss[SuperShelf]
  pay[Stripe / Razorpay]
  google[Google sign-in]
  sentry[Sentry]
  grafana[Grafana]
  hook[Customer's webhook endpoint]

  reader -->|opens page| site
  site -->|embeds viewer, SDK from cdn.| ss
  reader -->|reads document, lead form, telemetry| ss
  admin -->|dashboard| ss
  backend -->|API key: mint tokens| ss
  ss -->|signed events| hook
  ss <-->|checkout, subscription events| pay
  ss -->|ID token verification| google
  ss -->|errors| sentry
  ss -->|metrics, logs| grafana
```

### 3.2 Components

```mermaid
flowchart TB
  subgraph edge[Cloudflare]
    cf[DNS, TLS, CDN, WAF]
  end
  subgraph app[One container image]
    api[Express API]
    spa[React dashboard + viewer]
    sdk[Embed SDK]
    worker[Job worker<br/>in the API process]
    api --- spa
    api --- sdk
    api --- worker
  end
  pg[(PostgreSQL)]
  redis[(Redis<br/>rate-limit counters)]
  store[(Object storage<br/>R2 or S3)]
  cron[Cron jobs<br/>backup, restore test]

  cf --> api
  api --> pg
  api --> redis
  api --> store
  worker --> pg
  cron --> pg
  cron --> store
```

| Part | Where | Notes |
| --- | --- | --- |
| API | `server/` | routes, repos (data access), services and billing (logic) |
| Dashboard and viewer | `client/` | built into `client/dist`, served by the API; PDFs render to `<canvas>`, never as a raw file |
| Embed SDK | `sdk/supershelf.js` | a script tag or `<iframe>`; served from `cdn.` |
| Database | PostgreSQL via Drizzle | SQL migrations in `server/db/migrations`; embedded PGlite for development and tests |
| Files | `server/storage` | `local`, or `s3` for AWS S3, Cloudflare R2, MinIO |
| Jobs | `server/jobs` | a Postgres table consumed with `FOR UPDATE SKIP LOCKED`: webhooks, processing, cleanup, deletion, retention |
| Rate limits | `server/http/rateLimits.js` | in memory per instance, or shared via Redis when `REDIS_URL` is set (fails open) |
| Billing | `server/billing/` | plans and limits, Stripe and Razorpay adapters, webhooks |
| Observability | `server/instrument.js`, `server/observability/` | Sentry, `/api/health`, Prometheus `/metrics`, JSON logs |

The API is **stateless**: any number of instances can run behind a load balancer, because state lives in Postgres, Redis and object storage.

### 3.3 A reader opens a protected document

```mermaid
sequenceDiagram
  participant R as Reader's browser
  participant B as Customer's backend
  participant A as SuperShelf API
  participant O as Object storage

  B->>A: POST /tokens/generate (API key, documentId, expiry)
  A-->>B: signed token (HMAC-SHA256)
  B-->>R: page with the embed and the token
  R->>A: GET /documents/:id/view?token=...
  A->>A: verify signature, expiry, document, allowed domain
  A->>O: stream the file
  A-->>R: PDF stream (private, no-store)
  R->>A: POST /analytics/event (pages, time, searches)
```

The token is the only thing that grants access to a private document. It names the document, expires (24 hours by default, 30 days at most), and carries the
permissions. Allowed domains are enforced per document.

### 3.4 Lead capture, billing, export and deletion

- **Lead capture.** The form requires a ticked consent box; the server rejects a lead without `consent: true`, stores `consent_at` and the notice version,
  and queues a signed `lead.captured` webhook with retries. One person's leads can be erased by email, which leaves an audit entry containing a hash, not the email.
- **Billing.** The admin starts a checkout, pays at the provider, and the provider calls our webhook. The plan changes **only from a verified webhook**
  (signature over the raw body, timestamp tolerance, idempotent by event id). Uploads and invites check plan limits and return HTTP 402 over the limit. A downgrade never deletes data.
- **Export.** One ZIP streamed in constant memory: organization, members, documents and PDFs, leads, analytics, webhooks and API keys (without secrets), audit log. Limited to 5 per hour.
- **Deletion.** Typing the organization name starts a 14-day grace period (cancellable) or an immediate erase. One transaction deletes the organization and everything cascading from it,
  removes accounts that belonged to no other organization, and writes an `erasure_log` row (no personal data). Files are removed by jobs; backups age out within 35 days.

### 3.5 Data model

Core tables: `organizations`, `users`, `memberships`, `sessions`, `documents`, `document_texts`, `analytics_events`, `leads`, `api_keys`, `webhooks`, `webhook_deliveries`,
`audit_log`, plus `jobs` (the queue), `billing_events` (processed webhook ids) and `erasure_log`. Every tenant table has an `org_id` with `ON DELETE CASCADE`, which makes tenant isolation
and complete deletion simple and testable.

### 3.6 Security and privacy summary

- Viewing tokens are signed with the platform key, or with an **organization's own signing secret** that an admin generates in the dashboard like an API key (shown once, rotate, revoke; stored encrypted). One organization's secret never opens another's documents.
- Every query takes `org_id` from the authenticated caller, never from the request; tests check that one organization cannot read, change, export or erase another's data.
- Dashboard sessions: `HttpOnly`, `SameSite=Strict` cookie, only a SHA-256 of the token stored, plus a same-origin check. API keys are scoped and stored as hashes. Viewer tokens are signed and expire; their signing key can be rotated.
- Webhooks only reach public `https` hosts in production, are signed and retried. Uploads are signature-checked, size-limited and stored under generated keys. CSV cells that could run formulas are neutralised.
- TLS and WAF at Cloudflare; strict security headers; no advertising trackers; no cookies for readers; error reports have cookies, bodies and tokens removed.
- **Open items:** a Content Security Policy for the dashboard, and email verification for self-sign-up (which is why self-sign-up is off by default in production).

### 3.7 Deployment topologies

**Today: Render and Cloudflare R2.** `render.production.yaml` defines staging and production: the container image, managed Postgres and Redis, cron jobs for backups,
R2 buckets, Cloudflare in front. CI builds one image per commit, staging deploys it on every merge, and production promotes the same image from a `vX.Y.Z` tag.

**Target: AWS.** The same image runs unchanged.

```mermaid
flowchart TB
  user([Readers and admins]) --> cf[Cloudflare or CloudFront + WAF]
  cf --> alb[Application Load Balancer<br/>2 public subnets]
  subgraph vpc[VPC, 2 availability zones]
    alb --> t1[Fargate task AZ-a]
    alb --> t2[Fargate task AZ-b]
    t1 --> rds[(RDS PostgreSQL<br/>Multi-AZ)]
    t2 --> rds
    t1 --> ec[(ElastiCache Redis)]
    t2 --> ec
    t1 --> nat[NAT gateway] --> internet((Stripe, Sentry, webhooks))
    cron[EventBridge to ECS task:<br/>backup, restore test] --> rds
  end
  t1 --> s3[(S3 documents, versioned)]
  cron --> s3b[(S3 backups)]
  sm[Secrets Manager] --> t1
```

What changes on AWS: migrations run as a one-off ECS task that must succeed before the service updates; secrets come from Secrets Manager; S3 versioning replaces
the R2 workaround. Details: [DEPLOYMENT.md](DEPLOYMENT.md#larger-scale-aws).

### 3.8 Decisions worth knowing

| Decision | Why | Trade-off |
| --- | --- | --- |
| One container for API and dashboard | Simple; one image for every environment | The dashboard scales with the API |
| Postgres as the job queue | No extra system; transactional with the data | Not for very high throughput |
| Documents streamed through the API | Every view is checked, counted and revocable | Bandwidth passes through the API (see 4, step 1) |
| Embedded PGlite in development and tests | No setup; tests run the real SQL | Slightly slower start |
| Migrations as a release step | No races between instances; a failed migration stops the release | The deploy must run the step (CI and Render do) |
| Plan changes only from verified webhooks | A browser cannot grant itself a plan | A few seconds' delay after payment |
| Payment provider behind an interface | Stripe for international cards; Razorpay for India (UPI, INR) | Two adapters to maintain |

### 3.9 Known limitations

- No email verification yet for self-sign-up; no password reset flow.
- The lead form's consent wording is generic; customers must add their own notice where the law requires.
- Rate limits are per IP; one shared office IP can trip them (1,000 requests a minute for the API).
- The viewer deters copying and saving, but cannot stop a determined person from capturing what is displayed.
- Exports of very large organizations run in one long request; retry if it fails.
- The k6 load tests, the ZAP scan, real Stripe/Razorpay calls and the Docker image build were **not run** in the environment where this was written. Run them on staging (steps 6 and 8 above).

---

## 4. Future implementations

Ordered by what to do first. The first three matter before a large customer or before opening sign-up widely.

| # | Next step | Why | Effort |
| --- | --- | --- | --- |
| 1 | **Deliver PDFs by signed URL from object storage behind a CDN**, after the token check | Removes the bandwidth bill (R2 egress is free; a CDN is cheap) and API load | 1 to 2 weeks |
| 2 | **Monthly views allowance per plan** with overage billing | Plans limit documents and storage but not reads, the real cost | 3 to 5 days |
| 3 | **Email verification and password reset**, with a transactional email provider | Needed before open self-sign-up | 1 week |
| 4 | **Content Security Policy** for the dashboard (report-only first) | Last open finding in the ZAP baseline | 2 to 3 days |
| 5 | **Single sign-on (SAML/OIDC)** and per-organization security settings | Enterprise buyers ask early | 2 to 3 weeks |
| 6 | **Custom domains** for the viewer (`docs.customer.com`) | A common paid feature | 1 to 2 weeks |
| 7 | **Malware scanning** of uploads, optional PDF sanitising | Readers trust the files | 1 week |
| 8 | **Job queue on SQS** (or stay on Postgres until it is a bottleneck) | Only at very high job volume | 1 week |
| 9 | **Usage-based and annual billing**, invoices, GST/VAT handling | Revenue and compliance | 1 to 2 weeks |
| 10 | **Data residency** (EU and India) and DPDP **consent manager** support | Large and regulated customers | several weeks |
| 11 | **Read replica and analytics store** | When `analytics_events` outgrows the primary database | 1 to 2 weeks |
| 12 | **SOC 2 Type I, then II**, and a yearly external penetration test | Enterprise sales | ongoing |
| 13 | **Multi-region** active-passive | Only if the availability target requires it | several weeks |

**Suggested phases:** *Before the first large customer:* 1, 2. *Before opening sign-up:* 3, 4. *For enterprise deals:* 5, 6, 12. *At scale:* 8, 10, 11, 13.

---

## 5. Costing: AWS server and domain

### 5.1 The short answer

| Stage | Hosting | Per month | Per year | When it fits |
| --- | --- | --- | --- | --- |
| **Launch** (recommended start) | Render + Cloudflare R2 (what `render.production.yaml` sets up), staging and production | **$100 to $150** (₹9,000 to ₹13,500) | about $1,200 to $1,800 | first customers, up to a few thousand readers a month |
| **AWS, lean** | one Fargate task, small RDS, one load balancer; production only | **about $71** (₹6,400) | about $850 | you need AWS but traffic is small |
| **AWS, production-ready** | 2 tasks in 2 zones, Multi-AZ database, Redis, NAT, WAF | **about $260** (₹23,500); **$300** with staging | about $3,100 to $3,600 | paying customers who expect high availability |
| **AWS, scale** | 6 to 10 tasks, larger Multi-AZ database, replicas | **about $900 to $1,500** (₹81,000 to ₹135,000) | about $10,800 to $18,000 | thousands of active organizations |
| **Domain** (`.com`) | Cloudflare Registrar | **about $0.87** | **$10.46** (₹940) | always |

**The cost that surprises people is bandwidth for PDFs, not the servers** (section 5.5).

### 5.2 Domain

You need one domain. `app.`, `api.`, `cdn.` and `staging.` are free subdomains of it.

| Item | Cost | Notes |
| --- | --- | --- |
| `.com` at Cloudflare Registrar | **$10.46 per year** (≈ ₹940), same on renewal | sold at wholesale, so no renewal jump; WHOIS privacy and DNS included |
| `.com` elsewhere | $10 to $20 per year; often $1 to $3 the first year, then $15+ | compare the **renewal** price |
| `.in` | roughly ₹600 to ₹1,200 per year (**not verified**) | needs an Indian registrar; suits an India-first brand |
| `.io`, `.app`, `.dev` | about $12 to $50 per year | `.io` is the dearest |
| Route 53 registration | about $15 per year for `.com` | convenient inside AWS, costs more |
| DNS hosting | **free** at Cloudflare; **$0.50 per month** per zone in Route 53 | |
| TLS certificates | **free** (Cloudflare and AWS Certificate Manager) | |
| Business email (support@, legal@) | $0 to about $7 per user per month | the legal pages need a real contact address |

**Recommendation:** register at Cloudflare. DNS, CDN, firewall and registrar become one account, and the choice holds whether you host on Render or AWS.
Total domain cost for the first year: **about $10.46**, plus $0 to $84 if you buy business email for one person.

### 5.3 Launch hosting: Render and R2 (current setup)

Render prices are **approximate and not verified live**; check [render.com/pricing](https://render.com/pricing).

| Item | Staging | Production |
| --- | --- | --- |
| Web service | Starter, about $7 | 2 × Standard (2 GB), about $50 |
| PostgreSQL | smallest, about $6 | about $20 to $55 |
| Redis (Key Value) | free or about $10 | about $10 |
| Cron jobs (backups, restore test) | cents | cents |
| Cloudflare R2 | free to 10 GB, then $0.015 per GB-month; **egress free** | same |
| Cloudflare plan | Free | Free, or Pro about $25 for managed firewall rules |
| **Total** | **about $15 to $25** | **about $80 to $125** |

### 5.4 AWS monthly cost

**Unit prices used (US East):**

| Service | Price | Per month |
| --- | --- | --- |
| Fargate ARM (Graviton), per vCPU-hour | $0.03238 | $23.64 per vCPU |
| Fargate ARM, per GB-hour | $0.00356 | $2.60 per GB |
| RDS PostgreSQL `db.t4g.micro`, single-AZ | ≈ $0.016 per hour | $11.68 |
| RDS `db.t4g.small`, Multi-AZ | $0.064 per hour | $46.72 (single-AZ $23.36) |
| RDS gp3 storage | ≈ $0.115 per GB-month (double for Multi-AZ) | 100 GB Multi-AZ ≈ $23 |
| Application Load Balancer | $0.0225 per hour + ≈ $0.008 per LCU-hour | ≈ $16.43 + ≈ $5 |
| Public IPv4 address | $0.005 per hour | $3.65 each |
| NAT gateway | $0.045 per hour + $0.045 per GB | $32.85 + data |
| ElastiCache `cache.t4g.micro` | ≈ $0.016 per hour | $11.68 |
| S3 Standard | ≈ $0.023 per GB-month | 500 GB ≈ $11.50 |
| Data transfer out | ≈ $0.09 per GB after 100 GB free | see 5.5 |
| CloudFront | first 1 TB and 10 M requests free, then ≈ $0.085 per GB | |
| AWS WAF | $5 per ACL, $1 per rule, $0.60 per M requests | ≈ $15 |
| CloudWatch Logs | ≈ $0.50 per GB | ≈ $5 to $15 |
| Secrets Manager | $0.40 per secret | 10 ≈ $4 (SSM standard parameters are free) |

Graviton (ARM) Fargate is about 20% cheaper than x86; the image builds for both.

**Scenario A: lean** (one environment, no high availability; 50 GB of documents, a few thousand views a month)

| Line | Sizing | $/month |
| --- | --- | --- |
| Fargate | 1 task, 0.5 vCPU / 2 GB | 17.02 |
| RDS PostgreSQL | `db.t4g.micro`, single-AZ, 20 GB | 13.98 |
| Load balancer | 1 ALB | 22.27 |
| Public IPv4 | 1 task + 2 ALB addresses | 10.95 |
| S3 | 50 GB | 1.15 |
| Route 53, ECR | | 1.00 |
| CloudWatch | | 5.00 |
| **Total** | | **≈ $71** (₹6,400) |

One task means a deploy or crash is a short outage, and a single-AZ database has no automatic failover. Fine for a pilot; backups still work.

**Scenario B: production-ready** (500 GB of documents, 100 GB through NAT, 1 TB of reader traffic inside the CloudFront free tier)

| Line | Sizing | $/month |
| --- | --- | --- |
| Fargate | 2 tasks in 2 zones, 1 vCPU / 2 GB each | 57.68 |
| RDS PostgreSQL | `db.t4g.small` **Multi-AZ**, 100 GB | 69.72 |
| ElastiCache Redis | 1 × `cache.t4g.micro` | 11.68 |
| Load balancer | ALB + 2 public IPv4 addresses | 29.57 |
| NAT gateway | 1 gateway + address + 100 GB | 41.00 |
| S3 documents | 500 GB + requests | 12.50 |
| S3 backups | 100 GB of dumps | 2.30 |
| AWS WAF | 1 web ACL, a few rules | 15.00 |
| CloudWatch | logs and alarms | 15.00 |
| Secrets Manager, Route 53, ECR | | 6.00 |
| CloudFront | inside the free tier | 0 |
| **Production total** | | **≈ $260** (₹23,500) |
| Staging (shares the ALB, 1 small task, micro database) | | ≈ $40 |
| **Production plus staging** | | **≈ $300** (₹27,000) |

**Ways to cut it:** skip the NAT gateway by using public subnets with locked-down security groups and a free S3 gateway endpoint (saves about $41, costs about $7 in IPv4 addresses);
use Cloudflare's WAF instead of AWS WAF (saves $15); buy a Compute Savings Plan or Reserved Instances after three stable months (about 20 to 40% off Fargate and RDS).

**Scenario C: scale** (6 to 10 Fargate tasks of 2 vCPU / 4 GB, an `r6g.large` Multi-AZ database with a read replica, larger Redis, several TB of storage):
**$900 to $1,500 a month** before bandwidth. The database and bandwidth dominate; see section 4 steps 1, 8 and 11.

**One-off and credits:** moving to AWS is a few days of work (Terraform or CDK, the migration step, DNS). **AWS Activate** gives startups credits (up to about $1,000 without an investor, more through
an accelerator or VC), which can cover the first year of Scenario A or B. The 12-month free tier does not cover Fargate, so do not plan around it.

### 5.5 Bandwidth: the cost to watch

Documents are served through the API (so every view is token-checked and counted) with `Cache-Control: private, no-store`, so a CDN cannot cache them: every view leaves
the server for the internet. Using a 5 MB average PDF:

| Views per month | Data out | From AWS directly | Through CloudFront | From Cloudflare R2 |
| --- | --- | --- | --- | --- |
| 1,000 | 5 GB | $0 | $0 | $0 |
| 20,000 | 100 GB | $0 | $0 | $0 |
| 100,000 | 500 GB | ≈ $36 | $0 | $0 |
| 1,000,000 | 5 TB | ≈ $441 | ≈ $340 | $0 (read operations under $5) |
| 10,000,000 | 50 TB | ≈ $4,500 | ≈ $3,800 | $0 (read operations under $10) |

1. **Plan limits must price this in.** One viral 5 MB document with a million readers costs about $400 to deliver on AWS, yet the plans limit documents and storage, **not views**.
   Add a views allowance before selling a large plan (section 4, step 2).
2. **The fix is architectural** (section 4, step 1): after the token check, redirect to a short-lived signed URL on object storage behind a CDN. With R2 the bandwidth is free.
   This is why Render plus R2 is a good launch choice.

### 5.6 Other running costs

| Item | Cost |
| --- | --- |
| Sentry | free for one developer; Team about $26 per month |
| Grafana Cloud | free tier is enough to start |
| Uptime monitor | free tier to about $25 per month (at least two regions) |
| GitHub Actions | free for public repositories; 2,000 free minutes a month for private ones |
| Payment fees (Stripe or Razorpay) | roughly 2 to 3% plus a fixed fee per charge, plus 18% GST on the fee in India (**confirm with the provider**) |
| Support email, status page | $0 to about $30 per month |

### 5.7 Do the plans cover the costs?

Plans: Free, Starter $19 (₹1,499), Pro $79 (₹5,999), Business $249 (₹19,999) per month.

- Payment fees take about 3% plus GST on the fee: about $0.60, $2.50 and $8 per month.
- Storage is almost free: a full Pro plan (25 GB) costs about $0.60 a month on S3 or $0.38 on R2.
- **Break-even:** fixed cost of $260 (Scenario B) is covered by about **4 Pro customers** or 14 Starter customers. On the launch host (about $125), about **2 Pro customers**.
- The risk is bandwidth, not storage: add a views allowance per plan (for example Starter 5,000, Pro 50,000, Business 500,000 views) and bill overage, or move delivery to R2/CloudFront.

### 5.8 Recommended path and a first-year budget

1. **Now:** Render plus R2, domain at Cloudflare. About **$1,500 for the year** (hosting $125 × 12) **plus $10.46** for the domain, plus Sentry/Grafana/uptime on free tiers.
2. **At about 20 paying organizations, or the first request for a Mumbai region, a security questionnaire or a private network:** move to AWS Scenario B (about $260 a month, $3,100 a year).
   Apply for AWS Activate first.
3. **Before the first large customer:** ship signed-URL delivery from R2 or CloudFront, and add a views allowance.
4. **After three months of stable AWS usage:** buy a Savings Plan.

Remember to add legal and accounting costs (lawyer review of the legal texts, company registration, tax filings). They are outside the infrastructure estimate above.

### 5.9 Sources

AWS Fargate, RDS, ALB, NAT and public IPv4 pricing pages and the aggregators Vantage, CloudChipr, Spare Cores, CloudBurn and CloudZero; Cloudflare R2 pricing; the Cloudflare `.com` price from domainoffer.net.
Full links: [COSTING.md](COSTING.md#sources). **Not verified:** Mumbai-region AWS rates, Render's current plan prices, `.in` prices, payment-provider fees.

---

## 6. Where to go next

| I want to… | Read |
| --- | --- |
| Deploy it (Docker, Render, Cloudflare, R2, backups, AWS mapping) | [DEPLOYMENT.md](DEPLOYMENT.md) |
| Watch it (Sentry, uptime, metrics, dashboards, alerts) | [MONITORING.md](MONITORING.md) |
| Decide if it is ready to launch | [LAUNCH-CHECKLIST.md](LAUNCH-CHECKLIST.md) |
| Load test and security scan it | [LOAD-TESTING.md](LOAD-TESTING.md), [security/ZAP-AND-PENTEST.md](security/ZAP-AND-PENTEST.md) |
| Handle incidents, secrets, backups, data requests | [runbooks/](runbooks/) |
| Adapt the legal texts | [../legal/README.md](../legal/README.md) |
| Show a new customer how to start | [ONBOARDING.md](ONBOARDING.md) |
| The same material split into three files | [GETTING-STARTED.md](GETTING-STARTED.md), [ARCHITECTURE.md](ARCHITECTURE.md), [COSTING.md](COSTING.md) |

When behaviour or prices change, update this guide and the detailed document in the same pull request.
