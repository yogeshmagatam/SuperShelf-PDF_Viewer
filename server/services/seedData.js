import { PdfService } from './pdfService.js';
import { storage } from '../storage/index.js';
import { enqueue } from '../jobs/queue.js';
import * as orgsRepo from '../repos/orgs.js';
import { createDocument, getDocumentById } from '../repos/documents.js';
import { createLead } from '../repos/leads.js';
import { insertEvents } from '../repos/analytics.js';

/**
 * Seeds three demo documents with sample leads and analytics into an organization
 * (the default organization unless one is given). Does nothing if already seeded.
 */
export async function initSeedData({ orgId = null, log = console } = {}) {
  if (await getDocumentById('doc_sec_arch_2026')) {
    return; // Already initialized
  }
  let targetOrg = orgId || (await orgsRepo.getDefaultOrg())?.id;
  if (!targetOrg) targetOrg = (await orgsRepo.createOrg('Default organization', undefined, { plan: 'internal' })).id;

  async function saveDoc(doc) {
    const { filename, ...rest } = doc;
    await createDocument({ ...rest, orgId: targetOrg, storageKey: filename, status: 'processing' });
    await enqueue('document.process', { documentId: doc.id });
  }

  log.info('Seeding demo SuperShelf documents, leads and analytics...');

  // 1. Enterprise Security Whitepaper
  const secBuffer = PdfService.createDocumentPdf({
    title: 'SuperShelf Enterprise Security Architecture',
    subtitle: 'Zero-Trust PDF Streaming, DRM & Access Control',
    author: 'SuperShelf Security Research Group',
    pages: [
      {
        heading: '1. Executive Summary & Zero-Trust Threat Model',
        body: [
          'Modern document distribution suffers from a critical flaw: once a raw PDF file',
          'is sent or served via an HTTP link, the sender permanently surrenders control.',
          'SuperShelf eliminates this exposure by streaming encrypted page vectors to an',
          'embeddable, hardware-accelerated canvas viewer, preventing direct binary downloads.',
          '',
          '## Key Tenets of SuperShelf Security',
          '* Ephemeral Signed Tokens: Access is restricted by HMAC-SHA256 signatures with micro-expiries.',
          '* Server-Side DRM Enforcement: Binary payloads are never exposed to standard browser scrapers.',
          '* Dynamic Forensic Watermarking: Injects viewer identity, IP, and timestamp into rendered canvas.',
          '* Real-Time Revocation: Instant document access invalidation from the SuperShelf dashboard.'
        ]
      },
      {
        heading: '2. Cryptographic Token Signature Specifications',
        body: [
          'Viewer authorization is negotiated via signed payload envelopes:',
          'payload = base64Url({ docId, exp, allowDownload, allowPrint, userEmail })',
          'signature = HMAC_SHA256(payload, secretKey)',
          '',
          '## Token Lifecycle & Validation Flow',
          '* Your backend receives an authorized user request.',
          '* Your backend generates an HMAC token using the SuperShelf Node.js SDK.',
          '* The client loads supershelf.js and initializes SuperShelf({ documentId, token }).',
          '* SuperShelf edge validates the signature and streams page raster slices.',
          '* Expired tokens result in immediate stream termination and viewer lockdown.'
        ]
      },
      {
        heading: '3. Canvas Virtualization & Anti-Scraping Defenses',
        body: [
          'Traditional embedded iframes expose the browser default PDF viewer toolbar,',
          'enabling one-click Save As and automated headless print-to-PDF scraping.',
          '',
          '## Client-Layer Countermeasures',
          '* Context Menu Suppression: Right-click save and inspect actions are blocked.',
          '* Keyboard Interception: Ctrl+P, Ctrl+S, Cmd+P, Cmd+S shortcuts are trapped.',
          '* WebGL & 2D Canvas Slicing: Page elements are rendered directly to canvas bitmaps.',
          '* DOM Obfuscation: Content cannot be extracted via simple text-selection scrapers.'
        ]
      },
      {
        heading: '4. Lead Capture Gates & Demand Generation Integration',
        body: [
          'Documents function as high-intent lead magnets. SuperShelf provides native lead gates',
          'without requiring clumsy landing page form redirects.',
          '',
          '## Gating Modes',
          '* Upfront Gate: Demands work email and company name before page 1 is rendered.',
          '* Preview / Teaser Gate: Allows reading pages 1-2 before blurring subsequent pages.',
          '* Webhook Dispatch: Sends captured contact details directly to HubSpot or Salesforce.'
        ]
      },
      {
        heading: '5. Telemetry & Page-Level Engagement Heatmaps',
        body: [
          'Understanding reader dwell time per page enables sales teams to time outreach.',
          '',
          '## Metrics Collected in SuperShelf Analytics',
          '* Dwell Time per Page: Exact seconds spent analyzing individual charts or clauses.',
          '* Drop-Off Funnel: Detects where readers lose interest or abandon reading.',
          '* Search Term Tracking: Identifies which keywords prospects search for.',
          '* Device & Geographic Footprint: Identifies company IP subnet and regional traffic.'
        ]
      }
    ]
  });

  const secFileId = 'doc_sec_arch_2026.pdf';
  await storage.put(secFileId, secBuffer, 'application/pdf');

  const doc1 = {
    id: 'doc_sec_arch_2026',
    title: 'Enterprise Security & Zero-Trust Whitepaper',
    filename: secFileId,
    fileSize: secBuffer.length,
    numPages: 5,
    isPublic: false,
    theme: 'dark',
    accentColor: '#6366f1',
    settings: {
      allowDownload: false,
      allowPrint: false,
      preventTextSelection: true,
      restrictScreenCapture: true,
      allowedDomains: 'opencs.in',
      watermark: {
        enabled: true,
        text: 'SUPER_SHELF // RESTRICTED',
        opacity: 0.18,
        angle: -30
      },
      leadGate: {
        enabled: true,
        gateType: 'after_pages', // preview first 2 pages, gate after page 2
        pagesBeforeGate: 2,
        title: 'Unlock Full Enterprise Security Report',
        description:
          'Please provide your work email to continue reading the remaining 3 pages and architectural blueprints.',
        buttonText: 'Unlock Full Document',
        requireCompany: true
      }
    },
    viewCount: 342,
    leadCount: 48,
    createdAt: new Date(Date.now() - 14 * 86400000).toISOString()
  };
  await saveDoc(doc1);

  // 2. Investor Presentation Deck
  const pitchBuffer = PdfService.createDocumentPdf({
    title: 'SuperShelf — Series A Investor Deck',
    subtitle: 'The Next Generation Hosted PDF & Document Intelligence Cloud',
    author: 'SuperShelf Founders',
    pages: [
      {
        heading: '1. The Problem: The Static PDF is Broken',
        body: [
          'Over 2.5 trillion PDF documents are circulated annually across sales, legal,',
          'and marketing operations.',
          '',
          '## Why Legacy PDFs Fail',
          '* Zero Visibility: Once emailed as an attachment, engagement is completely invisible.',
          '* Zero Security: Unauthorized downloads and forwarding cannot be stopped.',
          '* Zero Lead Capture: Whitepapers are trapped behind clunky external landing pages.'
        ]
      },
      {
        heading: '2. The Solution: SuperShelf Document Cloud',
        body: [
          'SuperShelf turns documents into interactive, protected web assets.',
          '* Fast Global CDN delivery across edge nodes.',
          '* Canvas-based secure viewer running in any web application.',
          '* Page-by-page dwell time analytics and drop-off tracking.',
          '* Lead capture gates that turn readers into pipeline.'
        ]
      },
      {
        heading: '3. Traction & Unit Economics',
        body: [
          '## Current Metrics',
          '* $1.8M ARR with 180% Net Revenue Retention.',
          '* Over 45,000 documents hosted across 2,400 active businesses.',
          '* 99.99% viewer availability and sub-200ms page load times worldwide.'
        ]
      },
      {
        heading: '4. The Ask & Growth Roadmap',
        body: [
          'Raising $8M Series A to expand our edge streaming network, deepen AI semantic search,',
          'and release enterprise governance connectors for Google Drive and Box.'
        ]
      }
    ]
  });

  const pitchFileId = 'doc_pitch_deck.pdf';
  await storage.put(pitchFileId, pitchBuffer, 'application/pdf');

  const doc2 = {
    id: 'doc_pitch_deck',
    title: 'SuperShelf Series A Investor Presentation',
    filename: pitchFileId,
    fileSize: pitchBuffer.length,
    numPages: 4,
    isPublic: true,
    theme: 'dark',
    accentColor: '#10b981',
    settings: {
      allowDownload: true,
      allowPrint: false,
      preventTextSelection: false,
      watermark: {
        enabled: true,
        text: 'SERIES A CONFIDENTIAL // 2026',
        opacity: 0.15,
        angle: -25
      },
      leadGate: {
        enabled: true,
        gateType: 'upfront', // gate before viewing page 1
        pagesBeforeGate: 0,
        title: 'Request Access to Pitch Deck',
        description: 'Verify your investor credentials to access the confidential SuperShelf financial model.',
        buttonText: 'Request Investor Access',
        requireCompany: true
      }
    },
    viewCount: 684,
    leadCount: 92,
    createdAt: new Date(Date.now() - 7 * 86400000).toISOString()
  };
  await saveDoc(doc2);

  // 3. Developer SDK Guide
  const sdkBuffer = PdfService.createDocumentPdf({
    title: 'SuperShelf Developer SDK Quickstart',
    subtitle: 'Embedding Secure Viewers & Server Token Generation',
    author: 'SuperShelf DevRel',
    pages: [
      {
        heading: '1. Quickstart & Client Embed',
        body: [
          'Embedding the SuperShelf viewer takes only two lines of code:',
          '<script src="https://cdn.supershelf.io/sdk/supershelf.js"></script>',
          'SuperShelf({ documentId: "doc_123" }, "#pdf-container");',
          '',
          '## Framework Support',
          '* First-class support for React, Vue, Angular, Svelte, and plain JavaScript.',
          '* Responsive design adapting seamlessly to mobile, tablet, and desktop screens.'
        ]
      },
      {
        heading: '2. Node.js Backend Signature Generation',
        body: [
          'Generate signed viewing tokens from your secure API route:',
          'const token = supershelf.tokens.create({',
          '  documentId: "doc_sec_123",',
          '  expiresIn: 3600, // 1 hour',
          '  allowDownload: false',
          '});',
          'res.json({ token });'
        ]
      },
      {
        heading: '3. Webhook Events & Real-Time Sync',
        body: [
          'Listen for reader events directly in your webhook receiver:',
          '* document.viewed: Triggered when reader opens the document.',
          '* lead.captured: Triggered when a prospect submits their contact info.',
          '* document.completed: Triggered when reader finishes the last page.'
        ]
      }
    ]
  });

  const sdkFileId = 'doc_sdk_quickstart.pdf';
  await storage.put(sdkFileId, sdkBuffer, 'application/pdf');

  const doc3 = {
    id: 'doc_sdk_quickstart',
    title: 'SuperShelf SDK & Developer Guide',
    filename: sdkFileId,
    fileSize: sdkBuffer.length,
    numPages: 3,
    isPublic: true,
    theme: 'light',
    accentColor: '#3b82f6',
    settings: {
      allowDownload: true,
      allowPrint: true,
      preventTextSelection: false,
      watermark: {
        enabled: false,
        text: '',
        opacity: 0.1,
        angle: 0
      },
      leadGate: {
        enabled: false,
        gateType: 'none',
        pagesBeforeGate: 0,
        title: '',
        description: '',
        buttonText: '',
        requireCompany: false
      }
    },
    viewCount: 1250,
    leadCount: 14,
    createdAt: new Date(Date.now() - 3 * 86400000).toISOString()
  };
  await saveDoc(doc3);

  // Seed sample leads
  const mockLeads = [
    {
      documentId: 'doc_sec_arch_2026',
      documentTitle: 'Enterprise Security & Zero-Trust Whitepaper',
      name: 'Sarah Chen',
      email: 'schen@cloudscale-security.io',
      company: 'CloudScale Systems',
      role: 'VP Information Security',
      capturedAtPage: 2,
      createdAt: new Date(Date.now() - 2 * 3600000).toISOString()
    },
    {
      documentId: 'doc_sec_arch_2026',
      documentTitle: 'Enterprise Security & Zero-Trust Whitepaper',
      name: 'Marcus Vance',
      email: 'm.vance@fintech-fortress.com',
      company: 'Fintech Fortress',
      role: 'Chief Compliance Officer',
      capturedAtPage: 2,
      createdAt: new Date(Date.now() - 6 * 3600000).toISOString()
    },
    {
      documentId: 'doc_pitch_deck',
      documentTitle: 'SuperShelf Series A Investor Presentation',
      name: 'Elena Rostova',
      email: 'elena@vanguard-ventures.vc',
      company: 'Vanguard Ventures',
      role: 'General Partner',
      capturedAtPage: 0,
      createdAt: new Date(Date.now() - 18 * 3600000).toISOString()
    },
    {
      documentId: 'doc_pitch_deck',
      documentTitle: 'SuperShelf Series A Investor Presentation',
      name: 'David Sterling',
      email: 'david@apex-capital.com',
      company: 'Apex Capital Partners',
      role: 'Principal',
      capturedAtPage: 0,
      createdAt: new Date(Date.now() - 32 * 3600000).toISOString()
    }
  ];

  for (const lead of mockLeads) {
    await createLead({ ...lead, orgId: targetOrg });
  }

  // Seed sample analytics events
  const seedEvents = [];
  const pages1 = [1, 2, 3, 4, 5];
  const durations1 = [45, 62, 54, 38, 22]; // seconds per page
  for (let i = 0; i < 20; i++) {
    const sessionId = 'sess_' + Math.random().toString(36).substring(2, 9);
    for (let pIdx = 0; pIdx < pages1.length; pIdx++) {
      if (Math.random() > 0.8 && pIdx > 2) break; // drop off
      seedEvents.push({
        orgId: targetOrg,
        documentId: 'doc_sec_arch_2026',
        sessionId,
        type: 'page_view',
        page: pages1[pIdx],
        duration: Math.round(durations1[pIdx] * (0.8 + Math.random() * 0.4)),
        device: Math.random() > 0.3 ? 'Desktop (Chrome/Mac)' : 'Mobile (Safari/iOS)',
        location: ['San Francisco, US', 'London, UK', 'Tokyo, JP', 'Berlin, DE', 'Bengaluru, IN'][i % 5]
      });
    }
  }

  await insertEvents(seedEvents);
  log.info('Seed data successfully initialized.');
}
