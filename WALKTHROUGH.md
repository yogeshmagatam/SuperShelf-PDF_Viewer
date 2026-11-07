# 🚀 SuperShelf — Comprehensive Platform Walkthrough & Architecture Guide

Welcome to the **SuperShelf** codebase walkthrough. This document is a complete guide to understanding how SuperShelf works, how its frontend and backend connect, how its Zero-Trust DRM protections function, and how to navigate the codebase.

---

## 1. 💡 The Big Picture: What is SuperShelf?

When companies share confidential or monetized documents (eBooks, investor decks, legal contracts, proprietary courses, research whitepapers), normal sharing methods have a major vulnerability:
> **Once a user downloads or opens a normal PDF in their browser, they own the file.** They can print it, screen-capture it, forward it to competitors, or re-upload it publicly.

### SuperShelf's Solution:
SuperShelf is an enterprise-grade document delivery and protection platform inspired by CloudPDF:
1. **Hosted Cloud Storage**: PDFs are securely stored on the server and indexed by unique `documentId` identifiers.
2. **Vector-to-Canvas Streaming**: Instead of serving the raw `.pdf` binary, the server streams page vector packets directly into an HTML5 `<canvas>` in the browser using Mozilla PDF.js. The raw PDF is never exposed.
3. **Zero-Trust DRM Defense**: Disables context menus, intercepts printing (`Ctrl+P`), prevents direct file saving (`Ctrl+S`), sanitizes clipboard buffers during `PrintScreen`, and applies 0ms hardware-accelerated blur during screen captures (`Win + Shift + S`).
4. **Dynamic Forensic Watermarks**: Renders reader-specific details (user email, company name, timestamp) diagonally across pages to deter external camera photography.
5. **Lead Generation Gate**: Locks document access upfront or after $N$ pages until the reader provides their email and contact info.
6. **Telemetry & Reading Analytics**: Tracks dwell time per page in seconds, reader retention funnels, and search queries.

---

## 2. 🏛️ System Architecture

```
┌─────────────────────────────────────────────────────────────────────────────────────────┐
│                                SuperShelf Architecture                                  │
└─────────────────────────────────────────────────────────────────────────────────────────┘

     1. CLIENT EMBED LAYER                 2. SERVER LAYER                 3. SECURE VIEWER
  ┌─────────────────────────┐            ┌────────────────────┐         ┌─────────────────────────┐
  │  Customer Website       │  HTTP GET  │  Express API       │         │ SuperShelf Viewer       │
  │  (React, Vue, WordPress,│ ─────────> │  (Node.js Port     │         │  (HTML5 Canvas + PDF.js)│
  │   Plain HTML)           │            │   4000)            │         └────────────┬────────────┘
  └────────────┬────────────┘            └─────────┬──────────┘                      │
               │ <script src=".../sdk.js">         │ HMAC-SHA256 Token               │ Telemetry
               │                                   ▼                                 ▼
               │                        ┌──────────────────────┐        ┌─────────────────────────┐
               │                        │ Cryptographic Engine │ <──────┤ Real-time Ingestion     │
               └──────────────────────> │ • Token validation   │        │ • Page dwell time       │
                        Embed           │ • Role check (RBAC)  │        │ • Retention drop-off    │
                                        │ • Vector streaming   │        │ • Lead capture events   │
                                        └──────────┬───────────┘        └─────────────────────────┘
                                                   │
                                                   ▼
                                        ┌──────────────────────┐
                                        │ Storage Layer        │
                                        │ • db.json (Metadata) │
                                        │ • uploads/*.pdf      │
                                        └──────────────────────┘
```

---

## 3. 📂 Directory Structure & Codebase Map

```
d:\supershelf\
├── .gitignore                   # Git exclusion rules (node_modules, credentials, dist)
├── package.json                 # Project scripts
├── README.md                    # Core project introduction
├── WALKTHROUGH.md               # This walkthrough guide
├── test_supershelf.js           # Full 33-point automated verification test suite
│
├── sdk/
│   └── supershelf.js            # Universal client embed SDK for any external website
│
├── demo/
│   └── index.html               # Demo website demonstrating third-party embedding
│
├── lms/                         # EduSphere LMS (Standalone Academic Application, Port 5000)
│   ├── package.json             # Independent package manifest
│   ├── server.js                # LMS Application Server (Port 5000, zero external dependencies)
│   ├── .env                     # Stores SUPERSHELF_API_KEY and API URL
│   ├── index.html               # Single-page LMS Portal (E-Books Library, Reader, Simulator)
│   ├── app.js                   # LMS API Client, SDK reader mount & student permissions
│   └── styles.css               # LMS custom styles & responsive layout
│
├── server/                      # Node.js + Express Backend (Port 4000)
│   ├── index.js                 # Server entry point & static file hosting
│   ├── routes/
│   │   ├── auth.js              # RBAC authentication, session tokens & Google OAuth
│   │   ├── documents.js         # Document upload, metadata & secure streaming
│   │   ├── tokens.js            # HMAC-SHA256 viewing token generation
│   │   ├── analytics.js         # Telemetry ingestion, retention & search terms
│   │   ├── leads.js             # Lead gate capture engine & CSV export
│   │   ├── chat.js              # Document AI assistant route
│   │   └── apikeys.js           # Developer API key management
│   ├── services/
│   │   ├── db.js                # Database service managing persistent state
│   │   ├── tokenService.js      # HMAC-SHA256 signature generation & verification
│   │   ├── pdfService.js        # PDF parser & vector streaming
│   │   ├── aiService.js         # AI Q&A and summary engine
│   │   └── seedData.js          # Default documents, users & telemetry data
│   └── data/
│       ├── db.json              # Local persistent database
│       └── uploads/             # Encrypted PDF files stored on disk
│
├── client/                      # Frontend Application (React + Vite + Tailwind)
│   ├── vite.config.js           # Vite development and build configuration
│   ├── index.html               # Frontend HTML root
│   └── src/
│       ├── App.jsx              # Main router (Dashboard, Viewer, Standalone Embed)
│       ├── lib/api.js           # API client with error handling & ngrok support
│       ├── components/
│       │   ├── Navbar.jsx       # Top navigation header & user profile
│       │   ├── Auth/
│       │   │   └── LoginView.jsx         # Enterprise Sign In & Google OAuth (Public Sign Up disabled)
│       │   ├── Dashboard/
│       │   │   ├── DocumentList.jsx      # Document catalog & DRM settings modal
│       │   │   ├── AnalyticsView.jsx     # Visual charts for dwell time & retention
│       │   │   ├── LeadsView.jsx         # Captured leads table & CSV exporter
│       │   │   ├── DeveloperHub.jsx      # Live token signer & embed code generator
│       │   │   └── UploadModal.jsx       # Drag-and-drop PDF upload modal
│       │   ├── Viewer/
│       │   │   ├── SuperShelfViewer.jsx  # HTML5 Canvas viewer with anti-capture DRM
│       │   │   ├── ViewerToolbar.jsx     # Navigation, zoom, search & fullscreen
│       │   │   ├── WatermarkOverlay.jsx  # Forensic reader watermark overlay
│       │   │   ├── LeadCaptureGate.jsx   # Email capture form modal
│       │   │   └── AIChatDrawer.jsx      # Slide-out AI assistant drawer
│       │   └── Embed/
│       │       └── StandaloneViewerPage.jsx # Full-screen iframe-friendly viewer
│       └── styles/
│           └── index.css        # Tailwind styles & .drm-instant-blur class
│
└── .agents/
    └── skills/
        └── solid/               # Antigravity software craftsmanship skill
            ├── SKILL.md         # Professional engineering guidelines & checklists
            └── references/      # TDD, SOLID, Clean Code, & Architecture manuals
```

---

## 4. 🔐 The Zero-Trust Security & DRM Engine

### A. HMAC-SHA256 Token Authentication
- **Private by Default**: Any document marked `isPublic: false` rejects unauthenticated requests (`401 Unauthorized`).
- **Cryptographic Micro-Tokens**: Viewing tokens are formatted as `payload.signature`, signed using the master secret key.
- **Payload Constraints**: Tokens embed:
  - `docId`: Specific document identifier.
  - `exp`: UNIX expiration timestamp.
  - `dl`: Boolean controlling download permission (`true` or `false`).
  - `email`: Reader identity for watermarking and audit logs.
  - `wm`: Watermark text override.

### B. Anti-Screen Capture Defense
- **Targeted Canvas Blur**: On screenshot triggers, a 60px filter and `.drm-instant-blur` are applied synchronously to the canvas in 0ms, keeping the DRM warning overlay sharp and legible.
- **Windows Snipping Tool (`Win + Shift + S`)**:
  - Catches `Meta` + `Shift` + `S` and locks the blur state (`isCaptureLocked = true`).
  - Window defocus during shortcut execution maintains the lock.
  - Crop clicks on the screen are prevented from clearing the blur.
  - The document stays blurred throughout the entire crop.
- **Clipboard Sanitization**: Whenever `PrintScreen` or `blur` fires, clipboard text is immediately overwritten with security notice strings over multiple micro-intervals.
- **Reader Recovery**: Once the screenshot tool closes and the reader returns, clicking **Resume Reading** or pressing **Escape** restores normal reading mode.
- **Frictionless Defocus**: Normal tab switching or window minimization applies a soft blur that auto-restores as soon as you refocus the window.

---

## 5. 👥 User Roles & Access Control (RBAC)

SuperShelf enforces strict Role-Based Access Control:

| Role | Authoritative Identity | Privileges |
| :--- | :--- | :--- |
| **`admin`** | `admin@supershelf.io` | Full administrator rights: upload documents, modify DRM settings, delete files, view all leads, inspect system analytics. |
| **`user`** | All other email addresses (including Google OAuth logins) | Viewer permissions: read permitted documents, view shared embeds, interact with documents. |

Authentication routes use `resolveUserRole(email)` in `server/routes/auth.js` to guarantee single-admin authority.

---

## 6. 🌐 Embedding the Viewer on External Sites

SuperShelf can be embedded anywhere on the web using the universal SDK in `sdk/supershelf.js`:

```html
<!-- 1. Target Container -->
<div id="supershelf-container" style="width: 100%; height: 750px;"></div>

<!-- 2. SuperShelf Universal SDK -->
<script src="http://localhost:4000/sdk/supershelf.js"></script>

<!-- 3. Initialize with Token -->
<script>
  SuperShelf({
    documentId: 'doc_sec_arch_2026',
    token: 'YOUR_SIGNED_HMAC_TOKEN_HERE',
    theme: 'dark'
  }, '#supershelf-container');
</script>
```

---

## 7. 🚀 Everyday Commands Cheat-Sheet

| Task | Command |
| :--- | :--- |
| **Run Automated Verification Suite** | `node test_supershelf.js` |
| **Start Backend API Server** | `npm --prefix server start` |
| **Start Frontend Dev Server** | `npm --prefix client run dev` |
| **Build Frontend for Production** | `npm --prefix client run build` |
| **Install All Dependencies** | `npm run install:all` |

---

## 🧭 Where to Go to Make Changes

- **Change Login, Authentication or Google OAuth**: Edit [`client/src/components/Auth/LoginView.jsx`](file:///d:/supershelf/client/src/components/Auth/LoginView.jsx) and [`server/routes/auth.js`](file:///d:/supershelf/server/routes/auth.js).
- **Modify PDF Viewing or DRM / Anti-Capture**: Edit [`client/src/components/Viewer/SuperShelfViewer.jsx`](file:///d:/supershelf/client/src/components/Viewer/SuperShelfViewer.jsx).
- **Edit Viewer Toolbar Controls**: Edit [`client/src/components/Viewer/ViewerToolbar.jsx`](file:///d:/supershelf/client/src/components/Viewer/ViewerToolbar.jsx).
- **Adjust Watermark Styling or Angle**: Edit [`client/src/components/Viewer/WatermarkOverlay.jsx`](file:///d:/supershelf/client/src/components/Viewer/WatermarkOverlay.jsx).
- **Inspect or Modify Database Records**: Inspect [`server/data/db.json`](file:///d:/supershelf/server/data/db.json).

