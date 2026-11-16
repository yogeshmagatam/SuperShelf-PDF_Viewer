# 🚀 SuperShelf — Hosted PDF Cloud, Secure Viewer & Analytics Platform

> **SuperShelf** is a platform for secure PDF hosting: a canvas-rendered viewer you can embed anywhere, signed viewing tokens, reading analytics, and lead capture with consent.

---

## 🌐 Live deployment

| Part | Where | Plan |
| :--- | :--- | :--- |
| **Dashboard and landing page** | Vercel: <https://super-shelf-pdf-viewer.vercel.app> | Hobby (free) |
| **API** (Express, Docker) | Render web service `supershelf-pdf-api` | Free |
| **Database** | Render Postgres `supershelf-free-db` (Singapore) | Free, deleted 30 days after creation |
| **PDF storage** | Backblaze B2 bucket (S3-compatible, private, encrypted) | Free up to 10 GB |

Vercel serves the dashboard and forwards `/api`, `/sdk`, `/legal`, `/demo` and `/runtime-config.js` to Render (`client/vercel.json`), so the browser only ever talks to the Vercel domain.

**Deploys are automatic.** Every merge to `main` runs CI; when it passes, `.github/workflows/deploy-vercel.yml` deploys the dashboard to Vercel and checks the live site, and Render redeploys the API from `render.yaml`. Free-tier limits: the API sleeps after 15 idle minutes (the next request takes about a minute), and the free database must be replaced before it expires. Setup and limits are in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md#free-tier-on-render).

---

## 📑 System Architecture & Features

```
┌──────────────────────────────────────────────────────────────────────────────────┐
│                             SuperShelf Architecture                              │
└──────────────────────────────────────────────────────────────────────────────────┘

   1. CLIENT EMBED LAYER                2. SERVER LAYER                 3. SECURE VIEWER
 ┌──────────────────────┐             ┌─────────────────────┐        ┌───────────────────────┐
 │  Customer Website    │   HTTP GET  │  Your Backend API   │        │ SuperShelf Viewer     │
 │  (HTML, React, Vue,  │ ──────────> │  Node.js / Python   │        │  (Canvas Rendered)    │
 │   Wix, Squarespace)  │             │  Token request      │        └───────────┬───────────┘
 └──────────┬───────────┘             └──────────┬──────────┘                    │
            │ <script src=".../sdk.js">          │ HMAC-SHA256 Token             │ Telemetry & Events
            │                                    ▼                               │ (Dwell time, Search)
            │                         ┌─────────────────────┐                    ▼
            │                         │   SuperShelf API    │ <──────────────────┤
            └───────────────────────> │  • Token Validation │
                     Embed            │  • Page Streaming   │
                                      │  • Anti-Scraping    │
                                      └─────────────────────┘
```

| Feature | Implementation |
| :--- | :--- |
| **Storage & delivery** | Postgres for data, S3-compatible object storage for PDFs (Backblaze B2 live; AWS S3, Cloudflare R2, MinIO also work), streaming endpoint `/api/v1/documents/:id/view` |
| **Client embed layer** | Universal `supershelf.js` SDK (`window.SuperShelf(config, el)`), `<iframe>` embed route, framework guides |
| **Rendering engine** | HTML5 `<canvas>` rendering via Mozilla PDF.js; the raw PDF is never handed to the browser viewer |
| **Security** | Private by default, HMAC-SHA256 signed viewing tokens with expiry, per-organization signing secrets, right-click and print/save shortcuts blocked, watermark overlay |
| **Analytics** | Time on each page, reader drop-off, top searches, devices, an organization-wide overview, CSV export |
| **Lead capture** | Upfront or after-page-N gate, configurable fields, consent recorded with every lead, CSV export |
| **Team and access** | Admins and members, sign-in with Google or a password, admins set and reset members' passwords, activity log |
| **Developer API** | Scoped API keys (`documents:read`, `tokens:create`) with an access log, per-organization token-signing secrets, OpenAPI reference |
| **Data protection** | Retention limits delete old analytics, leads and logs on a schedule; data export, a reader's erasure and organization deletion through the API |

### 👥 Roles

| | Admin | Member |
| :--- | :---: | :---: |
| Documents: list, search, open in the viewer | ✅ | ✅ |
| Upload, document settings, delete | ✅ | — |
| Analytics, Leads Capture, API & Keys | ✅ | — |
| Team: add people, change roles, set passwords, activity log | ✅ | — |

Members see only the **Documents** tab.

**Giving someone access.** On **Team**, enter their email, optionally a password (12+ characters), and a role. Without a password they sign in with Google using that email. To add or change a password later, use **Set password** (or **Reset password**) next to their name: it signs them out everywhere and is recorded in the activity log. Admins cannot set their own password here, or the password of someone who also belongs to another organization.

---

## 📦 Directory Structure

```
supershelf/
├── package.json               # Root scripts (tests, lint, setup)
├── render.yaml                # Render Blueprint: free API + Postgres (live)
├── render.production.yaml     # Render Blueprint: paid staging + production
├── Dockerfile                 # Production image (API + built dashboard)
├── sdk/supershelf.js          # Universal embeddable client SDK
├── demo/index.html            # External website demo embedding SuperShelf
├── lms/                       # EduSphere LMS: a separate app that uses the API key
├── server/
│   ├── index.js               # Express app: API, SDK, health, legal pages
│   ├── config.js              # Environment settings and startup checks
│   ├── db/                    # Drizzle schema, migrations, Postgres / PGlite client
│   ├── repos/                 # Database access per table
│   ├── routes/                # documents, tokens, analytics, leads, apikeys,
│   │                          # signingSecrets, org (team, passwords), audit, auth,
│   │                          # billing, legal, docs (OpenAPI)
│   ├── services/              # tokens, sessions, auth, retention, export, deletion, ...
│   ├── storage/               # Local disk or S3-compatible storage
│   ├── jobs/                  # Postgres-backed background job queue
│   └── observability/         # Health checks, metrics
├── client/
│   ├── vercel.json            # Vercel build and forwarding to the API
│   └── src/
│       ├── App.jsx            # App shell, tabs by role
│       └── components/
│           ├── Landing/       # Landing page, legal and contact dialogs
│           ├── Auth/          # Sign-in and sign-up
│           ├── Dashboard/     # Documents, Analytics, Leads, API & Keys, Team
│           ├── Viewer/        # Canvas viewer, toolbar, watermark, lead gate
│           └── Embed/         # Standalone embed page
├── docs/                      # Guides, deployment, runbooks, security
├── legal/                     # Terms, privacy policy, DPA, sub-processors
├── .github/workflows/         # CI, Vercel deploy, staging/production deploys, checks
└── tests/
    ├── unit/                  # Pure service tests
    ├── api/                   # Vitest + Supertest against the real Express app
    ├── security/              # Security regression tests
    └── e2e/                   # Playwright: sign in → upload → embed → view → lead capture
```

---

## ⚡ Quickstart (local)

### 1. Configure secrets (first run only)
```bash
npm run setup
```
This creates `server/.env` with a random `SUPERSHELF_SECRET_KEY` and `ADMIN_PASSWORD`. Set `ADMIN_EMAIL` in that file. The server refuses to start without a secret; there are no built-in default credentials. See `server/.env.example` for every option (Google sign-in, CORS origins, embed domains, storage, and so on).

### 2. Start the SuperShelf Server (API + Viewer + Dashboard)
```bash
cd server
npm start
```
The server boots on `http://localhost:4000`, applies database migrations, creates the administrator from `ADMIN_EMAIL`/`ADMIN_PASSWORD`, starts the background job worker, and serves the dashboard, API and SDK. Sample documents are added only with `SEED_DEMO_DATA=true`.

**Database and storage.** Data lives in Postgres. Locally, with no `DATABASE_URL`, an embedded Postgres (PGlite) is kept in `server/data/pglite`, so no database server is needed. Stop the server with Ctrl+C before copying or editing that folder. In production set `DATABASE_URL` and `STORAGE_DRIVER=s3` with the `S3_*` settings. See `server/.env.example`.

**Upgrading from the JSON database.** On first start with an empty database, an existing `server/data/db.json` is imported automatically and renamed to `db.json.imported-<timestamp>`. To import into an existing database instead, run `npm run db:import -- path/to/db.json` in `server/`.

**Database commands** (in `server/`): `npm run db:migrate` applies migrations; `npm run db:generate` creates a migration after editing `db/schema.js`.

### 3. Endpoints & pages
- **Dashboard**: `http://localhost:4000`
- **Client embed SDK**: `http://localhost:4000/sdk/supershelf.js`
- **External website demo**: `http://localhost:4000/demo/index.html`
- **Standalone embed viewer**: `http://localhost:4000/embed/:documentId`
- **Health**: `/api/health` (database and storage, 503 when not ready) and `/api/health/live` (the process is up)
- **API reference** (OpenAPI): `http://localhost:4000/api/docs`, spec at `/api/v1/openapi.json`

### 4. Start the separate LMS application (EduSphere LMS)
The LMS is an independent third-party application on port 5000 that talks to SuperShelf only through an API key:
```bash
npm run lms
```
- **EduSphere LMS**: `http://localhost:5000`
- Configure `SUPERSHELF_API_KEY=<a key created in the SuperShelf dashboard>` in `lms/.env`.

### 5. Tests and code quality
Install everything once with `npm run install:all` (root, `server/` and `client/`).

| Command | What it runs |
| --- | --- |
| `npm test` | Unit, API (Vitest + Supertest) and security tests |
| `npm run test:security` | Only the security regressions (forged admin tokens, private documents, cross-organization access) |
| `npm run test:coverage` | The same with a coverage report in `coverage/` |
| `npm run build:client && npm run test:e2e` | Playwright end-to-end flow (first time: `npx playwright install chromium`) |
| `npm run lint` / `npm run format:check` | ESLint and Prettier (`npm run lint:fix`, `npm run format` to fix) |

Each test file gets its own in-memory Postgres (PGlite), throwaway data directory and random secrets, so tests never touch your real data.

GitHub Actions (`.github/workflows/ci.yml`) runs lint, format check, tests on Node 22 and 24, the client build, the Playwright flow and `npm audit` on every pull request and on `main`. Dependabot opens weekly update PRs and upgrades `vite` and `@vitejs/*` together.

---

## 🚢 Deployment

| Setup | Files | Notes |
| :--- | :--- | :--- |
| **Free (live)** | `render.yaml`, `client/vercel.json`, `.github/workflows/deploy-vercel.yml` | Dashboard on Vercel, API and Postgres on Render's free plan, PDFs in Backblaze B2. No card needed. |
| **Paid staging + production** | `render.production.yaml`, `deploy-staging.yml`, `deploy-production.yml` | Staging on every merge to `main`, production from `vX.Y.Z` tags, Redis, managed backups. Set Blueprint Path to `render.production.yaml`. |

```bash
docker compose up -d                      # Postgres, Redis and MinIO for local development
docker compose --profile app up --build   # the production image on http://localhost:8080
```

Step-by-step setup (Render Blueprint, Backblaze B2 keys, Vercel secrets `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`), domains, backups and restores: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

**Monitoring.** Sentry (API and browser), health checks, Prometheus `/metrics`, a Grafana dashboard and alert rules: [docs/MONITORING.md](docs/MONITORING.md). Runbooks: [incident response](docs/runbooks/incident-response.md), [rotating secrets](docs/runbooks/rotating-secrets.md), [restoring backups](docs/runbooks/restoring-backups.md), [data requests](docs/runbooks/data-requests.md).

**Launch.** Terms and DPA acceptance at sign-up (off by default: `SELF_SIGNUP_ENABLED=false`), consent on lead forms, retention limits, plan limits and Stripe or Razorpay billing on the server, k6 load tests and ZAP scans. Data export (`GET /api/v1/org/export`), a reader's erasure (`DELETE /api/v1/leads?email=`) and organization deletion (`POST /api/v1/org/deletion`) are available through the API for an admin session.

**Start with the [documentation index](docs/README.md)**: [getting started](docs/GETTING-STARTED.md), [architecture](docs/ARCHITECTURE.md), [costing](docs/COSTING.md), [launch checklist](docs/LAUNCH-CHECKLIST.md), [customer onboarding](docs/ONBOARDING.md).

---

## 🔐 How Token Security Works

1. **Private by default**: private documents reject requests without a valid viewing token (`401 Unauthorized`).
2. **Get a token from your backend**: call the API with an API key that has the `tokens:create` scope:
   ```bash
   curl -X POST https://super-shelf-pdf-viewer.vercel.app/api/v1/tokens/generate \
     -H "X-API-Key: $SUPERSHELF_API_KEY" -H "Content-Type: application/json" \
     -d '{"documentId": "doc_123", "expiresInSeconds": 3600, "allowDownload": false}'
   ```
   Or sign it yourself with your organization's signing secret (**API & Keys → Signing secret**):
   ```javascript
   import crypto from 'crypto';

   const now = Math.floor(Date.now() / 1000);
   const payload = Buffer.from(JSON.stringify({
     typ: 'ss.view',            // required
     docId: 'doc_123',
     iat: now,
     exp: now + 3600,           // keep it short; the API never issues more than 30 days
     dl: false,                 // download
     pr: false,                 // print
     email: 'reader@example.com',
     wm: 'CONFIDENTIAL',
     nonce: crypto.randomBytes(6).toString('hex')
   })).toString('base64url');

   const signature = crypto.createHmac('sha256', process.env.SUPERSHELF_SIGNING_SECRET).update(payload).digest('base64url');
   const token = `${payload}.${signature}`;
   ```
3. **Open the viewer**: pass the token to `SuperShelf({ documentId, token }, '#viewer')`. SuperShelf checks the signature and expiry, then streams the pages to the canvas.

Details, including secret rotation: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

---

## 📝 Recent changes

- **Hosting**: dashboard on Vercel, API and Postgres on Render's free plan, PDFs in Backblaze B2, deploys automatic on every merge to `main`. Health now has a liveness check (`/api/health/live`) and logs why readiness fails; storage settings are trimmed and their shape logged at startup.
- **Team**: admins can set a password when adding someone and set or reset members' passwords later. Members see only the Documents tab.
- **Removed**: customer webhooks (payment webhooks are unchanged; old webhook data is kept), the **Billing & Data** tab with its plan cards (billing, export, erasure and deletion remain on the server and API), and the landing page's Get started buttons.
- **Landing page**: feature icons in brand green, "Developer API" instead of "API and webhooks", privacy claims that match what the product does, a plainer footer "Contact Us".
