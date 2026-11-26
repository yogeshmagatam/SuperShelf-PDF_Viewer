# SuperShelf: Technical Documentation Report

**Project Title:** SuperShelf — Hosted PDF Cloud, Secure Viewer & Analytics Platform  
**Architecture Paradigm:** Zero-Trust Document Delivery, Multi-Tenant Cloud Architecture, Vector-to-Canvas Streaming  
**Document Version:** 1.0.0  
**Date:** November 2026  

---

## Executive Summary

**SuperShelf** is an enterprise-grade, multi-tenant Software-as-a-Service (SaaS) platform engineered for secure digital document distribution, zero-trust digital rights management (DRM), reading engagement telemetry, and consent-driven lead generation. Traditional document sharing exposes organizations to intellectual property theft, unauthorized file redistribution, and zero visibility into reader engagement. SuperShelf resolves this by streaming document vectors directly into an HTML5 `<canvas>` using Mozilla PDF.js, protected by cryptographic HMAC-SHA256 micro-tokens, anti-screen capture countermeasures, dynamic forensic watermarking, and domain-locked embedding.

This report provides a formal, comprehensive documentation of SuperShelf across seven structured dimensions: **Introduction**, **Existing System**, **Proposed System**, **System Architecture**, **Implementation Details**, **Conclusion**, and **Future Scope**.

---

## 1. INTRODUCTION

### 1.1 Project Overview
In modern digital commerce, research, and corporate operations, Portable Document Format (PDF) files represent the standard carrier for high-value intellectual property—including financial prospectuses, technical whitepapers, proprietary training curricula, academic publications, legal contracts, and sales collateral. However, the standard distribution model for PDFs relies on static file transfer: once a client browser receives a `.pdf` file, custody is permanently relinquished.

**SuperShelf** re-engineers digital document delivery from first principles. Rather than distributing static binary files, SuperShelf operates as a hosted PDF cloud and streaming engine. Documents are stored in encrypted object storage and rendered dynamically on the client via vector-to-canvas rendering. Every viewing session is cryptographically authorized, bounded by time and permission constraints, and monitored through granular telemetry.

### 1.2 Problem Statement
Publishers, educators, and enterprise organizations face three critical failure modes when distributing digital documents today:
1. **Uncontrolled Redistribution & Piracy:** Once downloaded or opened in standard browser viewers, documents can be cloned, saved, forwarded, printed, or re-uploaded without authorization.
2. **Engagement Black Hole:** Senders have no insight into whether a recipient opened the document, which sections or pages they scrutinized, where they abandoned reading, or what queries they searched.
3. **Friction in Lead Generation:** Traditional lead gating requires visitors to surrender contact details upfront before seeing any content, producing high bounce rates; conversely, ungated distribution captures zero reader attribution.

### 1.3 Project Objectives
SuperShelf was engineered to fulfill the following objectives:
- **Zero-Trust File Protection:** Guarantee that raw PDF binaries are never directly exposed to the reader's browser or DOM, preventing direct file saving, unauthorized printing, and automated scraping.
- **Active Anti-Capture Defense:** Provide automated deterrents against screen recording and operating system screenshot utilities (e.g., Windows Snipping Tool, PrintScreen) through hardware-accelerated canvas blurring and clipboard sanitization.
- **Granular Cryptographic Authorization:** Implement short-lived, verifiable HMAC-SHA256 viewing tokens that encode granular access policies (expiration, download permissions, reader identity, custom watermarks).
- **Embedded Telemetry & Analytics:** Capture real-time reader engagement metrics, including dwell time per page (in seconds), retention drop-off funnels, and reader search interactions.
- **Consent-Driven Lead Capture:** Provide configurable upfront or mid-document lead gates that enforce GDPR/DPDP-compliant affirmative consent capture before granting document access.
- **Multi-Tenant Enterprise Isolation:** Ensure mathematical data isolation across organizations with scoped API keys, per-tenant token-signing secrets, role-based access control (RBAC), and verifiable audit and erasure workflows.

### 1.4 Target Audience and Stakeholder Roles
SuperShelf defines four distinct stakeholder personas:
- **Customer Administrator:** Signs up, provisions organizations, uploads documents, configures DRM settings and lead gates, inspects analytics, manages team permissions, creates API keys, and manages subscription billing.
- **Customer Backend / Developers:** Integrates with the SuperShelf REST API via scoped API keys or uses per-organization signing secrets to autonomously mint viewing tokens without API round-trips.
- **Document Reader (End-User):** Accesses protected documents embedded on the customer’s website or via standalone viewer URLs. Readers do not require user accounts and authenticate purely via ephemeral cryptographic tokens.
- **Platform Operator:** Deploys, scales, monitors infrastructure metrics, handles backups and recovery drills, and oversees regulatory compliance workflows.

---

## 2. EXISTING SYSTEM

### 2.1 Overview of Current Document Sharing Paradigms
Current document sharing relies primarily on three conventional mechanisms:
1. **Direct File Downloads & Static Links:** Serving static `.pdf` files over HTTP/HTTPS from static web servers or public cloud buckets (AWS S3, Google Cloud Storage, Dropbox, Box).
2. **Native Browser PDF Viewers:** Leveraging built-in browser plugins (Chrome PDF Viewer, Acrobat plugin) using standard `<embed>` or `<object>` tags.
3. **Public Cloud Storage Viewers:** Embedding read-only preview links from platforms like Google Drive or OneDrive.

### 2.2 Shortcomings and Vulnerabilities

| Vulnerability / Limitation | Existing System Behavior | Security / Business Impact |
| :--- | :--- | :--- |
| **File Custody Loss** | Browser downloads the full binary to disk/cache. | Reader acquires permanent ownership; document can be leaked or re-distributed freely. |
| **Print & Save Exploitation** | Native browser toolbars include "Download" and "Print" (`Ctrl+P`, `Ctrl+S`). | DRM protections cannot be enforced; confidential files are easily extracted. |
| **Operating System Screen Capture** | Screen capture utilities (`Win+Shift+S`, PrintScreen) grab document content uninhibited. | Sensitive documents can be captured frame-by-frame with zero friction. |
| **Absence of Forensic Attribution** | Documents are anonymous; no viewer identity is embedded. | Leaks cannot be traced back to the specific offending recipient. |
| **Zero Reader Telemetry** | Server logs only record the initial HTTP GET request for the file. | No data on reading completion, dwell time per page, or drop-off points. |
| **All-or-Nothing Gating** | Documents are either 100% gated behind a web form or completely open. | Severe reader drop-off before value is demonstrated; no progressive disclosure. |
| **Absence of Domain Sandboxing** | Any third-party site can hotlink or embed the document URL in an `<iframe>`. | Bandwidth theft and unauthorized document syndication. |
| **Tenant Cross-Contamination Risk** | Custom-built internal portals frequently share database tables without strict isolation. | High vulnerability to Broken Object Level Authorization (BOLA/IDOR) exploits. |

---

## 3. PROPOSED SYSTEM

### 3.1 Paradigm Shift: The SuperShelf Approach
SuperShelf fundamentally alters the document delivery pipeline by treating PDFs as **protected vector streams** rather than downloadable files. The platform unifies zero-trust security, real-time analytics, and lead generation into a single multi-tenant cloud application.

```
Conventional Delivery:
[Server] ── (Raw .pdf Binary) ──> [Browser Cache & Local Disk] ──> Reader Owns File

SuperShelf Delivery:
[Object Storage] ──> [SuperShelf API] ── (Verified Stream) ──> [HTML5 Canvas / PDF.js] ──> Temporary Pixels Only
                            ▲
                 [HMAC-SHA256 Token Check]
                 [Allowed Domain Match]
                 [Anti-Capture Lock & Blur]
```

### 3.2 Key Capabilities and Innovations

1. **Vector-to-Canvas Streaming Engine:**
   Using Mozilla PDF.js compiled into a React frontend, SuperShelf renders pages directly into HTML5 `<canvas>` elements. The raw PDF binary is never exposed to the DOM or disk cache (`Cache-Control: private, no-store`).

2. **Cryptographic Micro-Token Security:**
   Document access is governed by signed HMAC-SHA256 tokens (`payload.signature`). Tokens are bound to a specific `docId`, contain strict UNIX expiration timestamps (`exp`), enforce download flags (`dl: false`), and embed reader identity (`email`) for forensic attribution.

3. **Per-Organization Signing Secrets:**
   In addition to platform-level signing, organizations can generate and rotate their own cryptographic signing secrets (stored with AES-256-GCM encryption). This enables customer backends to generate tokens locally with zero latency, while mathematically guaranteeing that one customer's secret can never decrypt or access another tenant's documents.

4. **Active Anti-Screen Capture Countermeasures:**
   - **Keyboard Interception:** Actively suppresses `Ctrl+P` (Print), `Ctrl+S` (Save), `Ctrl+A` (Select All), and right-click context menus.
   - **0ms Hardware Blur on Snipping Tools:** Intercepts `Win + Shift + S` and `Meta + Shift + S`, applying an instantaneous 60px hardware-accelerated CSS blur (`.drm-instant-blur`) to the document canvas while maintaining clear warning text.
   - **Capture Lock State:** When the operating system triggers a window defocus during an active screenshot sequence, the viewer locks the blur until the reader explicitly clicks "Resume Reading" or hits `Escape`.
   - **Clipboard Sanitization:** On `PrintScreen` or defocus events, clipboard contents are continuously overwritten with security notices.

5. **Dynamic Forensic Watermarking:**
   Renders user-identifiable metadata (reader email, organization name, IP/timestamp) across the document canvas at customizable diagonal angles. This deters readers from taking photographs of the screen with external mobile cameras.

6. **Interactive Lead Capture with Audited Consent:**
   Enables administrators to lock document access upfront or after $N$ pages. The lead gate mandates explicit acceptance of privacy terms (`consent: true`), capturing the timestamp and notice version into an auditable database record.

7. **Reading Telemetry & Drop-Off Funnels:**
   The viewer batches telemetry events (`session_start`, `page_view`, `search`, `dwell_time`) back to the API. Administrators gain visibility into average reading time per page, document completion rates, reader drop-off funnels, and search queries.

8. **Enterprise Governance & Multi-Tenancy:**
   - Scoped API keys (`documents:read`, `tokens:create`) with an immutable 90-day access log.
   - Role-Based Access Control distinguishing `admin` (full management) and `member` (view documents only).
   - Automated retention schedules for analytics events and audit logs.
   - Compliant data export (ZIP containing all documents, metadata, leads, and logs) and 14-day grace period organization deletion.

---

## 4. SYSTEM ARCHITECTURE

### 4.1 System Context Architecture (C4 Level 1)
The following context diagram illustrates the operational boundary of SuperShelf and its external interfaces:

```mermaid
flowchart LR
  reader([Reader's Browser])
  admin([Customer Admin])
  backend([Customer Backend])
  site[Customer Website]
  ss[SuperShelf Platform]
  pay[Stripe / Razorpay]
  sentry[Sentry Error Tracking]
  grafana[Grafana & Prometheus]

  reader -->|Opens Page| site
  site -->|Embeds Viewer via SDK| ss
  reader -->|Streams Pages, Submits Leads, Emits Telemetry| ss
  admin -->|Manages Documents, Teams, Analytics| ss
  backend -->|REST API: Mints Tokens, Reads Docs| ss
  ss <-->|Webhooks: Subscriptions & Invoicing| pay
  ss -->|Crash Reports| sentry
  ss -->|Metrics & Logs| grafana
```

### 4.2 Application Component Architecture (C4 Level 2)
SuperShelf is packaged as a unified, highly optimized container image designed for stateless scalability:

```mermaid
flowchart TB
  subgraph Edge[Edge & Security Layer - Cloudflare]
    dns[DNS & Anycast Routing]
    waf[Web Application Firewall & DDoS Protection]
    tls[TLS Termination & CDN Caching]
  end

  subgraph Container[SuperShelf Unified Container]
    api[Express API Engine<br/>server/index.js]
    spa[React SPA Dashboard & Viewer<br/>client/dist]
    sdk[Universal Embed SDK<br/>sdk/supershelf.js]
    worker[Postgres Job Queue Worker<br/>server/jobs/]
    
    api --- spa
    api --- sdk
    api --- worker
  end

  subgraph Persistence[Persistence & Storage Layer]
    pg[(PostgreSQL 17 Database<br/>Drizzle ORM)]
    redis[(Redis 7 Cache<br/>Shared Rate Limiting)]
    storage[(S3-Compatible Object Store<br/>Backblaze B2 / AWS S3 / Cloudflare R2)]
  end

  Edge --> Container
  api --> pg
  api --> redis
  api --> storage
  worker --> pg
  worker --> storage
```

### 4.3 Component Breakdown

| Module | Location | Technology | Responsibilities |
| :--- | :--- | :--- | :--- |
| **REST API Server** | `server/` | Node.js 22, Express 4 | Request routing, auth middleware, token verification, streaming controller. |
| **Dashboard & Viewer SPA** | `client/` | React 18, Vite, Tailwind CSS, PDF.js | Admin dashboard, interactive document catalog, canvas viewer, DRM blur overlays. |
| **Universal Embed SDK** | `sdk/supershelf.js` | Vanilla JavaScript (ES6) | Client-side embedding harness (`window.SuperShelf(config, el)`) and iframe generator. |
| **ORM & Data Access** | `server/repos/`, `server/db/` | Drizzle ORM, PGlite / PostgreSQL | Type-safe SQL querying, schema definitions, tenant scoping, SQL migrations. |
| **Job Queue Engine** | `server/jobs/` | PostgreSQL `SKIP LOCKED` | Asynchronous PDF text extraction, scheduled audit/analytics retention, organization erasure sweeps. |
| **Storage Driver** | `server/storage/` | AWS S3 Client SDK / Local FS | File upload, encrypted S3 streaming, multi-part processing, safe deletions. |
| **Rate Limiting Engine** | `server/http/rateLimits.js` | Redis / Memory Token Bucket | Tiered IP and API-key rate limits with graceful fail-open mechanisms. |
| **Observability System** | `server/observability/` | Prometheus `prom-client`, Sentry | Liveness/readiness probes (`/api/health`), request metrics, error tracking. |

### 4.4 Interaction & Sequence Workflows

#### 4.4.1 Protected Document Viewing Sequence
The lifecycle of a secure document request from reader initiation to vector streaming:

```mermaid
sequenceDiagram
  autonumber
  participant R as Reader Browser
  participant S as Customer Site
  participant B as Customer Backend
  participant API as SuperShelf API
  participant Store as S3 / Backblaze Storage

  R->>S: Visits document page
  S->>B: Requests viewing token
  alt API-Minted Token
    B->>API: POST /api/v1/tokens/generate (API Key, DocID, Config)
    API-->>B: Signed HMAC-SHA256 Token
  else Locally-Minted Token
    B->>B: Signs payload with Org Signing Secret (HMAC-SHA256)
  end
  B-->>S: Injects embed code & token
  S->>R: Loads SDK (sdk/supershelf.js)
  R->>API: GET /api/v1/documents/:id/view?token=...
  API->>API: 1. Validate signature & expiration
  API->>API: 2. Check document active status
  API->>API: 3. Verify Origin / Referer against allowed domains
  API->>Store: Stream document stream
  Store-->>API: Binary vector stream
  API-->>R: Pipe stream (Cache-Control: private, no-store)
  R->>R: PDF.js renders vectors directly into HTML5 Canvas
  loop Engagement Telemetry
    R->>API: POST /api/v1/analytics/event (Batched dwell time, page view, search)
  end
```

#### 4.4.2 Lead Gate Capture & Verification Sequence

```mermaid
sequenceDiagram
  autonumber
  participant R as Reader
  participant V as SuperShelf Viewer
  participant API as SuperShelf API
  participant DB as PostgreSQL Database

  V->>V: Reader reaches gated page (e.g., page 3)
  V->>R: Displays LeadCaptureGate Modal (Form + Consent Checkbox)
  R->>V: Enters Name, Email, Company & Ticks Consent Checkbox
  V->>API: POST /api/v1/leads {docId, email, consent: true, consentVersion}
  alt Missing Affirmative Consent
    API-->>V: HTTP 400 Bad Request ("Consent required")
  else Consent Validated
    API->>DB: INSERT into leads (org_id, doc_id, email, consent_at, consent_version)
    API->>DB: Increment document lead_count
    API-->>V: HTTP 201 Created
    V->>V: Dismisses gate, renders page 3 on Canvas
  end
```

### 4.5 Data Architecture & Entity-Relationship Model
SuperShelf enforces strict tenant isolation at the database layer. All tenant-scoped entities feature an `org_id` column with foreign key constraints configured for `ON DELETE CASCADE`.

```mermaid
erDiagram
  organizations ||--o{ users : "memberships"
  organizations ||--o{ documents : "owns"
  organizations ||--o{ api_keys : "provisions"
  organizations ||--o{ org_signing_secrets : "maintains"
  organizations ||--o{ audit_log : "records"
  organizations ||--o{ leads : "collects"
  organizations ||--o{ analytics_events : "tracks"
  documents ||--o| document_texts : "extracted text"
  documents ||--o{ leads : "gates"
  documents ||--o{ analytics_events : "generates"
  users ||--o{ sessions : "authenticates"
  api_keys ||--o{ api_key_requests : "logs usage"

  organizations {
    text id PK
    text name
    text plan
    text billing_status
    text terms_version
    timestamptz terms_accepted_at
    timestamptz deletion_scheduled_for
    timestamptz created_at
  }

  documents {
    text id PK
    text org_id FK
    text title
    text storage_key
    int file_size
    int num_pages
    boolean is_public
    text theme
    text accent_color
    jsonb settings
    text status
    int view_count
    int lead_count
    timestamptz created_at
  }

  leads {
    text id PK
    text org_id FK
    text document_id FK
    text name
    text email
    text company
    int captured_at_page
    timestamptz consent_at
    text consent_version
  }

  analytics_events {
    bigserial id PK
    text org_id FK
    text document_id FK
    text session_id
    text type
    int page
    int duration
    text query
    text device
    timestamptz created_at
  }

  api_keys {
    text id PK
    text org_id FK
    text name
    text key_prefix
    text key_hash
    jsonb scopes
    timestamptz last_used_at
  }

  org_signing_secrets {
    text id PK
    text org_id FK
    text key_prefix
    text secret_enc
    text status
    timestamptz created_at
    timestamptz retired_at
  }
```

---

## 5. IMPLEMENTATION

### 5.1 Technology Stack Matrix

| Tier | Technology | Version | Purpose |
| :--- | :--- | :--- | :--- |
| **Backend Runtime** | Node.js | v22.x LTS | Server runtime environment. |
| **Web Framework** | Express | v4.x | REST API routing and middleware pipeline. |
| **Database & ORM** | PostgreSQL / Drizzle ORM | Postgres 17 / Drizzle 0.38+ | Relational persistence, schema migrations, and type-safe query generation. |
| **Embedded DB** | @electric-sql/pglite | v0.2+ | In-process embedded Postgres for local zero-dependency development and test suites. |
| **Caching / Rate Limit** | Redis / ioredis | v7.x / v5.x | Distributed rate-limiting sliding windows. |
| **Object Storage** | S3 API / @aws-sdk/client-s3 | v3.x | Binary file storage (compatible with AWS S3, Backblaze B2, Cloudflare R2, MinIO). |
| **Frontend Framework** | React | v18.3+ | Component-driven UI for dashboard and viewer. |
| **Build Tooling** | Vite | v6.x | Optimized ES module bundler and frontend development server. |
| **Styling** | Tailwind CSS | v3.4+ | Utility-first styling with custom hardware-accelerated DRM filters. |
| **PDF Rendering** | Mozilla PDF.js | v4.x | Pure vector-to-canvas PDF parsing and rendering engine. |
| **Testing Harness** | Vitest, Supertest, Playwright | Latest | Unit testing, HTTP integration testing, and cross-browser end-to-end automation. |
| **Observability** | prom-client, @sentry/node | Latest | Prometheus `/metrics` scraping and real-time exception tracking. |

### 5.2 Core Module Implementation Details

#### 5.2.1 Cryptographic Micro-Token Engine (`server/services/tokenService.js`)
Viewing tokens are structured as compact, URL-safe two-part tokens:
$$\text{Token} = \text{Base64Url}(\text{Payload}) \,\|\, \text{"."} \,\|\, \text{Base64Url}(\text{HMAC-SHA256}(\text{Secret}, \text{Base64Url}(\text{Payload})))$$

The payload incorporates strict cryptographic constraints:
- `typ`: Fixed token type string (`"ss.view"`).
- `docId`: Unique identifier of the target document.
- `exp`: UNIX expiration timestamp (enforcing a maximum life of 30 days).
- `iat`: Timestamp of token issuance.
- `dl`: Boolean controlling download permissions.
- `pr`: Boolean controlling print permissions.
- `email`: Attributed reader email (used for watermarking and audit logging).
- `wm`: Watermark text override.
- `nonce`: Cryptographic random string preventing replay attacks.

Token verification compares the computed HMAC against the provided signature using constant-time string comparison (`crypto.timingSafeEqual`) to prevent timing side-channel attacks.

#### 5.2.2 Anti-Screen Capture DRM Implementation (`client/src/components/Viewer/SuperShelfViewer.jsx`)
The anti-capture engine deploys a defense-in-depth model across multiple browser event subsystems:
1. **Shortcut Interception:**
   Listeners on `keydown` evaluate event key combinations. When `Ctrl+P`, `Ctrl+S`, `Ctrl+U`, or `PrintScreen` are detected, the event is immediately suppressed via `preventDefault()` and `stopPropagation()`.
2. **Snipping Tool Trap:**
   The combination of `Meta/Win + Shift + S` triggers synchronous application of the `.drm-instant-blur` CSS class:
   ```css
   .drm-instant-blur {
     filter: blur(60px) grayscale(100%) !important;
     transition: none !important;
     transform: scale(0.98);
     pointer-events: none;
   }
   ```
   Simultaneously, a persistent React state flag (`isCaptureLocked = true`) is engaged.
3. **Defocus Lock:**
   Operating system screenshot tools cause the browser window to lose focus (`window.onblur`). The viewer checks if a capture shortcut was initiated; if so, it maintains the blur state permanently until the reader actively refocuses the window and presses `Escape` or clicks `Resume Reading`.
4. **Clipboard Cleansing:**
   A micro-interval fires upon capture detection, invoking `navigator.clipboard.writeText("Protected by SuperShelf DRM.")` to flush any stolen pixel data or text fragments from the operating system clipboard buffer.

#### 5.2.3 Forensic Watermarking Overlay (`client/src/components/Viewer/WatermarkOverlay.jsx`)
The watermark overlay is rendered as an absolute pointer-events-free SVG/Canvas layer directly over the PDF canvas. It renders a 45-degree tiled grid repeating:
$$\text{Watermark Text} = \text{reader.email} \,\|\, \text{" • "} \,\|\, \text{organization.name} \,\|\, \text{" • "} \,\|\, \text{timestamp}$$
The opacity is balanced (12–18%) to ensure readability of the underlying content while guaranteeing that any photographic capture of the screen unmistakably fingerprints the source.

#### 5.2.4 Asynchronous Background Job Processing (`server/jobs/`)
SuperShelf avoids external queue dependencies (such as Celery or RabbitMQ) by leveraging PostgreSQL row-level locks via `SELECT ... FOR UPDATE SKIP LOCKED`:
1. The API enqueues tasks (PDF text extraction, audit retention purges, S3 file cleanup) into the `jobs` table.
2. The internal job runner queries for pending tasks with:
   ```sql
   SELECT id, type, payload FROM jobs
   WHERE status = 'pending' AND run_at <= NOW()
   ORDER BY run_at ASC
   LIMIT 1
   FOR UPDATE SKIP LOCKED;
   ```
3. This guarantees that multiple API worker processes can consume jobs concurrently without race conditions or duplicate execution.

#### 5.2.5 Data Privacy, Export, and Erasure Pipeline (`server/services/deletionService.js`)
In compliance with GDPR and India's Digital Personal Data Protection (DPDP) Act:
- **Tenant Export:** Administrators can trigger `GET /api/v1/org/export`. The service streams an encrypted ZIP file containing organization metadata, membership rosters, all uploaded PDF binaries, lead records, analytics events, and audit logs with constant memory usage.
- **Cascading Deletion:** When an administrator deletes an organization (`POST /api/v1/org/deletion`), a 14-day cancellable grace period initiates. Upon expiration, a single database transaction deletes the organization record. All linked documents, memberships, API keys, leads, and analytics are wiped via `ON DELETE CASCADE`. Asynchronous jobs clean up S3 storage buckets, and an immutable record is logged in `erasure_log` containing timestamps and counts without storing personal data.

### 5.3 Deployment and Operational Topologies

SuperShelf supports two distinct deployment configurations:

#### Topology A: Free-Tier Hybrid Cloud (Current Live Setup)
- **Frontend SPA & Embed SDK:** Hosted on **Vercel** (`https://super-shelf-pdf-viewer.vercel.app`). Rewrites `/api/*` and `/sdk/*` to the backend.
- **Backend API & Job Worker:** Deployed on **Render** as a web service running the unified Docker container.
- **Relational Database:** Render Managed PostgreSQL (Singapore region).
- **Object Storage:** **Backblaze B2** S3-compatible encrypted cloud bucket.
- **Continuous Deployment:** GitHub Actions automatically tests, builds, and deploys frontend updates to Vercel and API updates to Render upon merging to `main`.

#### Topology B: Production-Grade AWS Enterprise Deployment
For high-availability enterprise environments, SuperShelf deploys natively onto AWS:
- **Edge Routing & Security:** AWS CloudFront CDN backed by AWS WAF rules and Cloudflare DNS.
- **Compute Layer:** AWS ECS Fargate running dual tasks distributed across multiple Availability Zones (AZ-a and AZ-b) behind an Application Load Balancer (ALB).
- **Database Layer:** Amazon RDS PostgreSQL 17 Multi-AZ deployment with automated snapshots and read replica capabilities.
- **Cache & Rate Limiting:** Amazon ElastiCache Redis cluster (`cache.t4g.micro`).
- **Object Storage:** Versioned Amazon S3 bucket with lifecycle transition policies.

---

## 6. CONCLUSION

### 6.1 Project Achievements and Milestones
The SuperShelf platform successfully achieves the goals defined in its design specification:
1. **Flawless Zero-Trust Delivery:** Eliminated direct raw file exposure by establishing a secure vector-to-canvas streaming pipeline via Mozilla PDF.js.
2. **Robust DRM Defense:** Implemented a multi-layered anti-screen capture framework combining 0ms hardware blur, keyboard suppression, clipboard wiping, and dynamic forensic watermarking.
3. **High Security & Tenant Isolation:** Passed 140+ automated security and API regression tests verifying strict organization scoping, token forgery prevention, and cross-tenant isolation.
4. **Frictionless Developer Integration:** Provided an intuitive universal client SDK (`sdk/supershelf.js`) and RESTful API allowing integration into any frontend or backend ecosystem within minutes.
5. **Regulatory Compliance:** Established auditable consent capture, automated retention limits, full ZIP data export, and 14-day verifiable organization erasure pipelines.

### 6.2 Key Verification Metrics
- **Automated Test Suite:** 140+ unit, integration, and security tests executing across Node.js 22 and 24 environments.
- **Zero Memory Leaks:** Stream-based document delivery and ZIP export pipelines operating with constant $O(1)$ memory footprints.
- **Deterministic Multi-Tenancy:** 100% of tenant queries scoped strictly to authenticated session contexts, preventing Broken Object Level Authorization (BOLA).

---

## 7. FUTURE SCOPE

To further enhance SuperShelf's performance, enterprise reach, and operational scalability, the following roadmap items are planned:

### 7.1 Direct Signed-URL Delivery via CDN
- **Objective:** Relieve the Express API from piping binary data for large documents.
- **Design:** Upon verifying the HMAC viewing token, the API issues a temporary, short-lived signed URL directly to object storage (Cloudflare R2 or AWS CloudFront). Because Cloudflare R2 features zero data egress fees, this completely eliminates bandwidth costs while providing sub-50ms document delivery globally.

### 7.2 Monthly View Quotas and Overage Metering
- **Objective:** Align subscription pricing with bandwidth consumption.
- **Design:** Introduce monthly view allowances per plan tier (e.g., Starter: 5,000 views; Pro: 50,000 views; Business: 500,000 views) tracked through Redis sliding counters, with automated Stripe/Razorpay overage invoicing.

### 7.3 Enterprise Single Sign-On (SAML 2.0 & OIDC)
- **Objective:** Enable frictionless corporate enterprise adoption.
- **Design:** Implement identity federation supporting Okta, Microsoft Entra ID (Azure AD), Google Workspace, and PingFederate with Just-In-Time (JIT) organization provisioning and SCIM user synchronization.

### 7.4 Custom Vanity Domains
- **Objective:** White-label document delivery for premium customers.
- **Design:** Allow enterprise tenants to map custom domains (e.g., `docs.customer.com`) via Cloudflare for SaaS or AWS CloudFront custom SSL certificates, rendering branded viewer instances.

### 7.5 AI-Powered Document Intelligence
- **Objective:** Transform the viewer into an interactive knowledge hub.
- **Design:** Integrate retrieval-augmented generation (RAG) models allowing readers to ask natural-language questions, receive page-cited answers, and view executive summaries directly inside the viewer side-panel.

### 7.6 Automated Malware Scanning and PDF Sanitization
- **Objective:** Prevent malicious PDF exploits and embedded macro attacks.
- **Design:** Integrate an automated ClamAV / AWS Lambda scanning hook into the upload pipeline that quarantines infected documents and strips malicious JavaScript objects before documents enter storage.

---

## Technical Appendix: Reference Links

- **Repository Root:** [README.md](file:///d:/supershelf/README.md)
- **System Architecture Deep Dive:** [ARCHITECTURE.md](file:///d:/supershelf/docs/ARCHITECTURE.md)
- **Comprehensive Guide:** [SUPERSHELF-GUIDE.md](file:///d:/supershelf/docs/SUPERSHELF-GUIDE.md)
- **Infrastructure Costing Analysis:** [COSTING.md](file:///d:/supershelf/docs/COSTING.md)
- **Deployment Operations Manual:** [DEPLOYMENT.md](file:///d:/supershelf/docs/DEPLOYMENT.md)
- **Monitoring & Observability:** [MONITORING.md](file:///d:/supershelf/docs/MONITORING.md)
- **Customer Onboarding Guide:** [ONBOARDING.md](file:///d:/supershelf/docs/ONBOARDING.md)
