# System architecture

How SuperShelf is built, how a request moves through it, what it stores, and where it is going. Diagrams use
[Mermaid](https://mermaid.js.org/), which GitHub renders.

## 1. What SuperShelf is

SuperShelf is a **multi-tenant SaaS for sharing PDFs securely**. A customer (an *organization*) uploads PDFs, embeds a protected viewer on its
own website, sees how readers use each document, and can ask readers for their contact details before they continue (a *lead gate*).

| Who | What they do |
| --- | --- |
| **Customer admin** | signs up, uploads documents, sets protections, reads analytics and leads, manages the team and billing |
| **Customer's backend** | calls the API with an API key to mint short-lived viewing tokens |
| **Reader** | opens a document on the customer's website, may fill in the lead form; never has an account |
| **Operator** (you) | runs the platform: deploys, monitors, handles incidents and data requests |

Principles the design follows: **private by default**, **every record belongs to an organization and every query is scoped to it**,
**secrets only in the environment**, **one image for every environment**, and **everything that can fail is observable**.

## 2. System context

```mermaid
flowchart LR
  reader([Reader])
  admin([Customer admin])
  backend([Customer's backend])
  site[Customer's website]
  ss[SuperShelf]
  stripe[Stripe / Razorpay]
  sentry[Sentry]
  grafana[Grafana: metrics and logs]

  reader -->|opens page| site
  site -->|embeds viewer, SDK from cdn.| ss
  reader -->|reads document, lead form, telemetry| ss
  admin -->|dashboard| ss
  backend -->|API key: mint tokens, read documents| ss
  ss <-->|checkout, subscription events| stripe
  ss -->|errors| sentry
  ss -->|metrics, logs| grafana
```

## 3. Components

```mermaid
flowchart TB
  subgraph edge[Cloudflare]
    cf[DNS, TLS, CDN, WAF]
  end
  subgraph app[One container image]
    api[Express API<br/>server/index.js]
    spa[React dashboard + viewer<br/>client/dist]
    sdk[Embed SDK<br/>sdk/supershelf.js]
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
| API | `server/` (Express 4, Node 22) | routes in `routes/`, data access in `repos/`, business logic in `services/` and `billing/` |
| Dashboard and viewer | `client/` (React 18, Vite, Tailwind, PDF.js) | built into `client/dist` and served by the API; PDFs render to `<canvas>`, never as a raw file |
| Embed SDK | `sdk/supershelf.js` | one script tag or `<iframe>` for customers; served from `cdn.` |
| Database | PostgreSQL 17 through Drizzle ORM | SQL migrations in `server/db/migrations`; embedded PGlite in development and tests |
| Files | `server/storage` | `local` disk (development), `s3` for AWS S3, Cloudflare R2, MinIO |
| Jobs | `server/jobs` | a table in Postgres consumed with `FOR UPDATE SKIP LOCKED`: document processing, cleanup, deletion, retention |
| Rate limits | `server/http/rateLimits.js` | in memory per instance, or shared through Redis when `REDIS_URL` is set |
| Billing | `server/billing/` | plans and limits, Stripe and Razorpay adapters, webhook processing |
| Legal | `legal/` and `server/routes/legal.js` | Terms, Privacy Policy, DPA and sub-processors, served at `/legal` |
| Observability | `server/instrument.js`, `server/observability/` | Sentry, `/api/health`, Prometheus `/metrics` |
| Other folders | `demo/` | an example customer site that embeds the viewer; not part of the product image |

The API is **stateless**: any number of instances can run behind a load balancer, because state is in Postgres, Redis and object storage.

## 4. Key flows

### 4.1 A reader opens a protected document

```mermaid
sequenceDiagram
  participant R as Reader's browser
  participant S as Customer's site
  participant B as Customer's backend
  participant A as SuperShelf API
  participant O as Object storage

  R->>S: open the page
  S->>B: render page
  B->>A: POST /tokens/generate (API key, documentId, expiry)
  A-->>B: signed token (HMAC-SHA256)
  B-->>S: page with the embed and the token
  R->>A: GET /documents/:id/view?token=...
  A->>A: verify signature, expiry, document, allowed domain
  A->>O: stream the file
  A-->>R: PDF stream (private, no-store)
  R->>A: POST /analytics/event (batches: pages, time, searches)
```

The token is the only thing that grants access to a private document. It names the document, expires (24 hours by default, 30 days at most), and
carries the permissions (download, print, watermark text). The API checks the `Origin`/`frame-ancestors` rules per document, so the viewer
only works on the sites the customer allows.

**Who signs the token.** By default the platform key (`SUPERSHELF_SECRET_KEY`). An organization can generate its **own signing secret** in the dashboard
(API & Keys, Token Signing Secret), the same flow as an API key: shown once, rotated, revoked. Its tokens are then signed and verified with that secret
only, so one organization's secret can never open another organization's documents. Secrets are stored AES-256-GCM encrypted (key derived from the platform key),
one is `active` (signs), up to two are `retired` (still verify during rotation), and revoking one ends its tokens at once. Tokens signed with the platform
key before the switch keep working for at most 30 days (the longest token life), then only the organization's secrets are accepted.

A customer who prefers to sign tokens locally, without calling the API, can: a token is `base64url(payload) + "." + base64url(HMAC-SHA256(secret, base64url(payload)))`
where the payload is JSON with `typ: "ss.view"`, `docId`, `exp` and `iat` (Unix seconds; keep `exp - iat` short, the API itself never issues more than 30 days), `dl` and `pr` (booleans), `email`, `wm` and a random `nonce`.

### 4.2 Lead capture

```mermaid
sequenceDiagram
  participant R as Reader
  participant V as Viewer (lead gate)
  participant A as API

  V->>R: show form and consent checkbox
  R->>V: details, ticks consent
  V->>A: POST /leads (consent: true)
  A->>A: store lead with consentAt and notice version
  A-->>V: 201
```

A lead without consent is rejected. The organization can erase one person's leads by email (`DELETE /leads?email=`), which also updates counters and
leaves an audit entry that does not contain the email.

### 4.3 Subscription and plan limits

```mermaid
sequenceDiagram
  participant U as Admin
  participant A as API
  participant P as Stripe / Razorpay

  U->>A: POST /billing/checkout {plan}
  A->>P: create checkout session / subscription
  P-->>A: payment page URL
  A-->>U: URL (browser goes to the provider)
  U->>P: pays
  P->>A: webhook (signed): subscription active
  A->>A: verify signature, ignore duplicates, set plan
  Note over A: uploads and member invites now check the plan limits
```

The plan of an organization changes **only from a verified provider webhook** (signature checked over the raw bytes, with a timestamp tolerance for
Stripe, and idempotent by event id). Limits are checked on upload and when adding a member: a request over the limit gets HTTP 402 with the limit
that was hit. A downgrade never deletes data; the organization just cannot add more until it is under the limit.

### 4.4 Export and deletion

```mermaid
flowchart LR
  a[Admin: Export] --> z[ZIP streamed from the database and storage<br/>constant memory, 5 per hour]
  b[Admin: Delete organization<br/>types the name] --> g[Grace period 14 days<br/>cancel any time]
  g --> p[Hourly sweep queues org.purge]
  b -->|immediate| p
  p --> t[One transaction: delete the organization,<br/>cascade all its rows, remove orphaned accounts,<br/>write erasure_log]
  t --> f[storage.delete jobs remove the PDFs]
  t --> k[Backups age out within 35 days]
```

Billing stops when deletion is requested. `erasure_log` keeps only an id, timestamps and counts, as proof that erasure happened.
Retention jobs also delete old analytics events and audit entries on a schedule.

**Analytics.** The viewer batches events (`session_start`, `page_view` with the seconds spent on the page the reader just left, `search`, `lead_gate_shown`, `session_end`) to `POST /analytics/event`. A *session* is one viewer load, identified by a random id; no reader identity is stored. **Location** is a country and city worked out when events arrive (`server/services/geo.js`) from the headers of the edge named in `GEO_HEADERS` (`vercel` or `cloudflare`), or else the country of the browser's time zone; the IP address is never stored. **Live visitors** (`GET /analytics/live`) reads `viewer_presence`, one row per open viewer, refreshed by every event and by a `heartbeat` every 30 seconds (heartbeats are not kept as events), and forgotten after 75 seconds of silence. `GET /analytics/sessions` lists sessions, newest first, with a cursor. `GET /analytics/overview?days=7|30|90|365` aggregates all of an organization's documents in SQL (sessions, reading time, completion = reached the last page, leads, places, devices, searches, a zero-filled daily series) and compares the period with the one before it; `GET /analytics/documents/:id?days=` gives the per-page view of one document. The "Worth a look" insights are plain rules with minimum-reader thresholds, in `server/services/analyticsOverview.js`.

## 5. Data model

```mermaid
erDiagram
  organizations ||--o{ memberships : has
  users ||--o{ memberships : "belongs to"
  organizations ||--o{ documents : owns
  organizations ||--o{ api_keys : has
  organizations ||--o{ audit_log : records
  organizations ||--o{ leads : collects
  documents ||--o| document_texts : "extracted text"
  documents ||--o{ analytics_events : "viewed in"
  documents ||--o{ leads : "gates"
  users ||--o{ sessions : "signed in as"
  organizations ||--o{ sessions : "scoped to"
  organizations {
    text id PK
    text name
    text plan
    text billing_status
    text billing_provider
    text billing_subscription_id
    text terms_version
    timestamptz deletion_scheduled_for
  }
  documents {
    text id PK
    text org_id FK
    text storage_key
    int file_size
    jsonb settings
  }
  leads {
    text id PK
    text org_id FK
    text email
    timestamptz consent_at
    text consent_version
  }
```

Other tables: `api_key_requests` (the per-key access log), `org_signing_secrets` (encrypted per-organization token-signing secrets), `jobs` (the queue), `billing_events` (processed payment-provider webhook ids), `erasure_log` (proof of erasure, no personal data). `webhooks` and `webhook_deliveries` are left over from the removed outgoing-webhooks feature: nothing writes to them, and they are kept only so existing rows are not deleted.
Every tenant table has an `org_id` with `ON DELETE CASCADE`, which is what makes organization deletion complete and safe.

## 6. Security, privacy and tenancy

- **Tenant isolation.** Every query takes an `org_id` from the authenticated caller, never from the request body. Automated tests check that one organization cannot read,
  change, export or erase another's data.
- **Authentication.** Dashboard: an `HttpOnly`, `SameSite=Strict` session cookie (only a SHA-256 of the token is stored), plus a same-origin check on state-changing requests. API:
  scoped keys (`documents:read`, `tokens:create`), one per client, stored as hashes. Only an administrator session can create a key, change its permissions or revoke it; a key itself is refused on those routes. Every request made with a key is logged (time, method, path without query string, status, IP, user agent) in `api_key_requests` and shown per client in the dashboard (connected clients, connections, refused requests); the log is purged after `API_KEY_LOG_RETENTION_DAYS` (90). Viewer: signed, expiring tokens.
- **Secrets.** Platform secrets only in environment variables, never in the image or the repository; viewer-token keys can be rotated without breaking tokens in circulation.
  Organization signing secrets are generated from the dashboard and stored encrypted (section 4.1).
- **Uploads.** PDF signature check, 50 MB limit, files stored under generated keys (no user-controlled paths).
- **CSV and exports.** Cells that start with `=`, `+`, `-` or `@` are neutralised.
- **Transport and edge.** TLS and WAF at Cloudflare; strict security headers; per-document `frame-ancestors`.
- **Privacy by design.** Consent recorded with the lead; export and erasure for each organization; retention limits; error reports with cookies, bodies and tokens removed; no advertising trackers; no cookies for readers.
- **Open items.** A Content Security Policy for the dashboard, and email verification for self-sign-up (section 7).

## 7. Where it will grow

Ordered by what to do first. The first three matter before a large customer or before opening sign-up widely.

| # | Next step | Why | Rough effort |
| --- | --- | --- | --- |
| 1 | **Deliver PDFs by signed URL from object storage behind a CDN**, after the token check | Removes the bandwidth bill (R2 egress is free, CDN is cheap) and the load on the API. See [COSTING.md](COSTING.md#5-bandwidth-the-cost-to-watch) | 1 to 2 weeks |
| 2 | **Monthly views allowance per plan**, with overage billing | Plans limit documents and storage but not reads, which is the real cost | 3 to 5 days |
| 3 | **Email verification and a password reset flow**, with a transactional email provider | Needed before open self-sign-up; stops fake accounts | 1 week |
| 4 | **Content Security Policy** for the dashboard (report-only first) | Last open finding in the ZAP baseline | 2 to 3 days |
| 5 | **Single sign-on (SAML/OIDC)** and per-organization security settings | Enterprise buyers ask for it early | 2 to 3 weeks |
| 6 | **Custom domains** for the viewer (`docs.customer.com`) | A common paid feature; needs certificate management | 1 to 2 weeks |
| 7 | **Malware scanning** of uploads and optional PDF sanitising | Customers' readers trust the files | 1 week |
| 8 | **Move the job queue to SQS** (or keep Postgres until it is a bottleneck) | Only needed at very high job volume | 1 week |
| 9 | **Usage-based and annual billing**, invoices and tax handling (GST, VAT) | Revenue growth and compliance | 1 to 2 weeks |
| 10 | **Data residency** (EU and India deployments) and **consent manager** support under the DPDP Rules | Large and regulated customers | several weeks |
| 11 | **Read replica and analytics store** for the dashboard analytics queries | When `analytics_events` outgrows the primary database | 1 to 2 weeks |
| 12 | **SOC 2 Type I, then Type II**, and an external penetration test each year | Enterprise sales | ongoing |
| 13 | **Multi-region** active-passive | Only if the availability target requires it | several weeks |

## 8. Deployment topologies

**Today (launch): Render and Cloudflare R2.** `render.production.yaml` defines staging and production: a web service from the container image, managed Postgres and Redis, cron
jobs for backups, R2 buckets, Cloudflare in front. CI builds one image per commit, staging deploys it on every merge, and production promotes the same image from a `vX.Y.Z` tag.

**Target (scale): AWS.** The same image runs unchanged.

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

What changes: the pre-deploy command becomes a one-off ECS task that must succeed before the service updates; secrets come from Secrets Manager;
S3 versioning replaces the R2 workaround. See [DEPLOYMENT.md](DEPLOYMENT.md#larger-scale-aws) and the cost in [COSTING.md](COSTING.md).

## 9. Decisions worth knowing

| Decision | Why | Trade-off |
| --- | --- | --- |
| One container, API and dashboard together | Simple to deploy and reason about; one image for every environment | The dashboard scales with the API |
| Postgres for the job queue | No extra system to run; transactional with the data | Not for very high throughput (see step 8) |
| Documents streamed through the API | Every view is checked, counted and can be revoked | Bandwidth and load pass through the API (see step 1) |
| Embedded PGlite for development and tests | No database setup; tests run the real SQL and migrations | Slightly slower start-up |
| Migrations run as a release step, not at start | No races between instances; a failed migration stops the release | A deployment must run the step (CI and Render do) |
| Plan changes only from verified webhooks | A browser cannot grant itself a plan | Takes a few seconds after payment to appear |
| Pay provider behind an interface (Stripe or Razorpay) | Stripe for international cards, Razorpay for India (UPI, INR) | Two adapters to maintain |

## 10. Known limitations

- Self-sign-up has no email verification yet, so it is off by default in production.
- The lead form's consent wording is generic: customers must add their own notice where the law requires.
- Rate limits are per IP; one shared office IP can trip them (they are generous: 1,000 requests a minute for the API).
- The PDF viewer deters copying and saving in the browser, but cannot technically prevent a determined user from capturing what is displayed.
- Exports of very large organizations run in one long request; if one fails, retry, or run it from a worker (future step).
- The legal texts are templates and **must be reviewed by a lawyer** before launch.
