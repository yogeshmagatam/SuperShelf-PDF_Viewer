# 🚀 SuperShelf — Hosted PDF Cloud, Secure Viewer & Analytics Platform

> **SuperShelf** is a production-grade platform providing secure PDF cloud storage, hardware-accelerated canvas viewing, cryptographic token access control, telemetry analytics, and built-in lead generation magnets.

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
 │   Wix, Squarespace)  │             │  SDK Signer         │        └───────────┬───────────┘
 └──────────┬───────────┘             └──────────┬──────────┘                    │
            │ <script src=".../sdk.js">          │ HMAC-SHA256 Token             │ Telemetry & Events
            │                                    ▼                               │ (Dwell time, Search)
            │                         ┌─────────────────────┐                    ▼
            │                         │ SuperShelf Edge CDN │ <──────────────────┤
            └───────────────────────> │  • Token Validation │
                     Embed            │  • Vector Streaming │
                                      │  • Anti-Scraping DRM│
                                      └─────────────────────┘
```

| Feature | Implementation | Status |
| :--- | :--- | :--- |
| **Storage & Delivery** | Encrypted local & CDN-ready file storage, unique `documentId`, streaming endpoint `/api/v1/documents/:id/view` | ✅ Fully Implemented |
| **Client Embed Layer** | Universal `supershelf.js` SDK (`window.SuperShelf(config, el)`), `<iframe>` embed route, framework guides | ✅ Fully Implemented |
| **Rendering Engine** | Hardware-accelerated HTML5 `<canvas>` rendering via Mozilla PDF.js (raw PDF binary never exposed to browser viewer) | ✅ Fully Implemented |
| **Security & DRM** | Private by default, HMAC-SHA256 signed micro-tokens with expiry, right-click disabled, print/save shortcuts intercepted (`Ctrl+P`, `Ctrl+S`), forensic watermark overlay | ✅ Fully Implemented |
| **Analytics Engine** | Telemetry ingestion: dwell time per page (seconds), reader drop-off retention funnel, top search terms, device breakdown, CSV export | ✅ Fully Implemented |
| **Lead Generation Gate** | Upfront gate (before page 1) or preview teaser gate (after page N), configurable fields, real-time lead capture table, CSV export | ✅ Fully Implemented |
| **Developer Tools** | Interactive Live Token Signer, Client Embed Generator (HTML, React, Vue, Svelte, Iframe, CMS), Server SDK (Node, Python, cURL), API Keys | ✅ Fully Implemented |

---

## 📦 Directory Structure

```
C:\Users\hi\.gemini\antigravity\scratch\supershelf
├── package.json               # Root scripts
├── sdk/
│   └── supershelf.js          # Universal embeddable client SDK
├── demo/
│   └── index.html             # External website demo embedding SuperShelf
├── server/
│   ├── index.js               # Express API and static app server (Port 4000)
│   ├── routes/
│   │   ├── documents.js       # Document upload, streaming & CRUD
│   │   ├── tokens.js          # Cryptographic HMAC token generator
│   │   ├── analytics.js       # Dwell time & retention analytics
│   │   ├── leads.js           # Lead capture gate ingest & CSV export
│   │   └── apikeys.js         # API Key management
│   ├── services/
│   │   ├── db.js              # Resilient JSON database
│   │   ├── tokenService.js    # HMAC-SHA256 signing & validation
│   │   ├── pdfService.js      # PDF parsing & binary streaming
│   │   └── seedData.js        # Realistic seed documents & telemetry
│   └── data/
│       ├── db.json            # Persistent documents & analytics database
│       └── uploads/           # Stored PDF binaries
├── client/
│   ├── index.html
│   ├── vite.config.js
│   ├── src/
│   │   ├── App.jsx            # Main app router & layout
│   │   ├── components/
│   │   │   ├── Navbar.jsx
│   │   │   ├── Viewer/        # SuperShelf Canvas Viewer, Toolbar, Watermark, Lead Gate
│   │   │   ├── Dashboard/     # DocumentList, AnalyticsView, LeadsView, DeveloperHub, UploadModal
│   │   │   └── Embed/         # StandaloneViewerPage
│   │   └── styles/index.css   # Tailwind directives & DRM CSS classes
└── tests/
    ├── unit/                  # Pure service tests (hashing, sessions, auth, CSV, email)
    ├── api/                   # Vitest + Supertest against the real Express app
    ├── security/              # Regression tests for the Phase 1 security fixes
    └── e2e/                   # Playwright: login → upload → embed → view → lead capture
```

---

## ⚡ Quickstart

### 1. Configure secrets (first run only)
```bash
npm run setup
```
This creates `server/.env` with a random `SUPERSHELF_SECRET_KEY` and `ADMIN_PASSWORD`. Set `ADMIN_EMAIL` in that file. The server refuses to start without a secret; there are no built-in default credentials. See `server/.env.example` for every option (Google sign-in, CORS origins, embed domains, and so on).

### 2. Start the SuperShelf Server (API + Viewer + Dashboard)
```bash
cd server
npm start
```
The server boots on `http://localhost:4000`, applies database migrations, creates the administrator from `ADMIN_EMAIL`/`ADMIN_PASSWORD`, seeds demo documents (outside production), starts the background job worker, and serves the dashboard, API, and SDK.

**Database and storage.** Data lives in Postgres. Locally, with no `DATABASE_URL`, an embedded Postgres (PGlite) is kept in `server/data/pglite`, so no database server is needed. In production set `DATABASE_URL` and `STORAGE_DRIVER=s3` (AWS S3, Cloudflare R2, MinIO). See `server/.env.example`.

**Upgrading from the JSON database.** On first start with an empty database, an existing `server/data/db.json` is imported automatically (users, organization roles, API keys, documents, leads, analytics) and renamed to `db.json.imported-<timestamp>`. To import into an existing database instead, run `npm run db:import -- path/to/db.json` in `server/`.

**Database commands** (in `server/`): `npm run db:migrate` applies migrations (run before starting a new release); `npm run db:generate` creates a migration after editing `db/schema.js`.

### 3. Available Endpoints & Pages
- **SuperShelf Web Dashboard**: `http://localhost:4000`
- **Client Embed SDK**: `http://localhost:4000/sdk/supershelf.js`
- **External Partner Website Demo**: `http://localhost:4000/demo/index.html`
- **Standalone Embed Viewer Route**: `http://localhost:4000/embed/:documentId`
- **API Health**: `http://localhost:4000/api/health`
- **API reference** (OpenAPI): `http://localhost:4000/api/docs`, spec at `/api/v1/openapi.json`

#### Webhooks, API key scopes and team (Phase 3)
- **Webhooks** (Team tab, or `/api/v1/webhooks`): `lead.captured` and `document.ready`. Each delivery is signed with `X-SuperShelf-Signature: t=<unix>,v1=<hex>`, where `v1` is the HMAC-SHA256 of `"<t>.<raw body>"` with the webhook secret. Failed deliveries retry with increasing delays (6 attempts). In production, targets must be public https URLs.
- **API key scopes**: `documents:read` and `tokens:create`. Create keys with only what an integration needs.
- **Team and activity** (admin only): add people, change roles, and review an audit log of sensitive actions.

### 4. Start the Separate LMS Application (EduSphere LMS)
The LMS is an independent third-party application running on Port 5000, communicating with SuperShelf solely via the API key:
```bash
npm run lms
```
- **EduSphere LMS Application**: `http://localhost:5000`
- Configured with `SUPERSHELF_API_KEY=<a key created in the SuperShelf dashboard>` in `lms/.env`
- Demonstrates e-books catalog retrieval and secure viewer embedding with allocated permissions.

### 5. Tests and code quality
Install the root tooling once with `npm run install:all` (root, `server/` and `client/`).

| Command | What it runs |
| --- | --- |
| `npm test` | Unit, API (Vitest + Supertest) and security tests |
| `npm run test:security` | Only the Phase 1 security regressions (forged admin tokens, private documents, cross-organization IDOR) |
| `npm run test:coverage` | The same with a coverage report in `coverage/` |
| `npm run build:client && npm run test:e2e` | Playwright end-to-end flow (first time: `npx playwright install chromium`) |
| `npm run lint` / `npm run format:check` | ESLint and Prettier (`npm run lint:fix`, `npm run format` to fix) |

Each test file gets its own in-memory Postgres (PGlite), throwaway data directory and random secrets, so tests never touch your real data. The end-to-end server (`tests/e2e/server.js`) does the same on port 4100. To point the server itself at a different data location, set `SUPERSHELF_DATA_DIR`.

GitHub Actions (`.github/workflows/ci.yml`) runs lint, format check, tests on Node 22 and 24, the client build, the Playwright flow and `npm audit` (high/critical fails the build) on every pull request. Dependabot (`.github/dependabot.yml`) opens weekly update PRs for each package and for the workflow actions.

### 6. Docker and deployment

```bash
docker compose up -d                      # Postgres, Redis and MinIO for local development
docker compose --profile app up --build   # the production image on http://localhost:8080
```

Staging deploys on every merge to `main`; production deploys from `vX.Y.Z` tags, and migrations run as a release step before new instances start. Hosting (Render + Cloudflare R2, or AWS), Cloudflare domains, backups and restores are covered in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

### 7. Monitoring and operations

Sentry (API and browser), `/api/health` readiness checks, Prometheus `/metrics`, a Grafana dashboard and alert rules are set up in [docs/MONITORING.md](docs/MONITORING.md). Runbooks: [incident response](docs/runbooks/incident-response.md), [rotating secrets](docs/runbooks/rotating-secrets.md) and [restoring backups](docs/runbooks/restoring-backups.md).

### 8. Launch: legal, billing, load and security tests

Sign-up with Terms and DPA acceptance, consent on lead forms, per-organization data export and deletion, retention limits, plans with limits and Stripe or Razorpay billing, k6 load tests and ZAP scans.
**Start with the [documentation index](docs/README.md)**: [getting started](docs/GETTING-STARTED.md), [architecture](docs/ARCHITECTURE.md), [costing (AWS and domain)](docs/COSTING.md),
[launch checklist](docs/LAUNCH-CHECKLIST.md), [customer onboarding](docs/ONBOARDING.md).

---

## 🔐 How Token Security Works

1. **Private by Default**: Documents marked private reject requests missing a valid token (`401 Unauthorized`).
2. **Backend Signing**: Your server signs an HMAC token specifying permissions and expiration:
   ```javascript
   import crypto from 'crypto';

   const payload = Buffer.from(JSON.stringify({
     docId: 'doc_sec_arch_2026',
     exp: Math.floor(Date.now() / 1000) + 3600, // 1 hour
     dl: false, // Disallow download
     email: 'prospect@acme.com',
     wm: 'RESTRICTED'
   })).toString('base64url');

   const signature = crypto.createHmac('sha256', process.env.SUPERSHELF_SECRET).update(payload).digest('base64url');
   const token = `${payload}.${signature}`;
   ```
3. **Viewer Authentication**: Pass this token to `SuperShelf({ documentId, token }, '#viewer')`. SuperShelf validates the signature and streams encrypted page vectors to the canvas!

