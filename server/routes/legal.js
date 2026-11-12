import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { marked } from 'marked';
import { config } from '../config.js';

const router = express.Router();

const legalDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'legal');

export const LEGAL_PAGES = Object.freeze({
  privacy: { file: 'privacy-policy.md', title: 'Privacy Policy' },
  terms: { file: 'terms-of-service.md', title: 'Terms of Service' },
  dpa: { file: 'dpa.md', title: 'Data Processing Addendum' },
  subprocessors: { file: 'subprocessors.md', title: 'Sub-processors' }
});

const escapeHtml = s =>
  String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** Values substituted for {{placeholders}}. Anything unset shows up as a visible [SET ...] marker. */
export function legalValues() {
  const l = config.legal;
  const missing = name => `[SET ${name}]`;
  return {
    version: l.version,
    appUrl: config.appUrl,
    companyName: l.companyName || missing('LEGAL_COMPANY_NAME'),
    companyAddress: l.companyAddress || missing('LEGAL_COMPANY_ADDRESS'),
    contactEmail: l.contactEmail || missing('LEGAL_CONTACT_EMAIL'),
    grievanceOfficerName: l.grievanceOfficerName || missing('LEGAL_GRIEVANCE_OFFICER_NAME'),
    grievanceOfficerEmail: l.grievanceOfficerEmail || missing('LEGAL_GRIEVANCE_OFFICER_EMAIL'),
    governingLaw: l.governingLaw,
    jurisdictionCity: l.jurisdictionCity || missing('LEGAL_JURISDICTION_CITY'),
    retentionAnalyticsDays: config.retention.analyticsDays || 'an unlimited number of',
    retentionAuditDays: config.retention.auditDays || 'an unlimited number of',
    billingProviderNote: { stripe: 'Stripe', razorpay: 'Razorpay' }[config.billing.provider] || 'our payment provider'
  };
}

export function fillTemplate(markdown, values = legalValues()) {
  return markdown.replace(/\{\{(\w+)\}\}/g, (m, key) => (key in values ? escapeHtml(values[key]) : m));
}

const cache = new Map();
function loadPage(slug) {
  const page = LEGAL_PAGES[slug];
  if (!page) return null;
  if (!cache.has(slug)) cache.set(slug, fs.readFileSync(path.join(legalDir, page.file), 'utf8'));
  return { ...page, markdown: cache.get(slug) };
}

const shell = (title, body) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${escapeHtml(title)} · SuperShelf</title>
<style>
  /* Brand palette: Woodsmoke #0c0c0d, Regal Blue #01427a, Malibu #6dcffb, Cerise Red #e14177, Dove Gray #6c6c6c, Silver Chalice #afafaf */
  :root { color-scheme: light dark; --bg:#ffffff; --fg:#0c0c0d; --muted:#6c6c6c; --line:#d7d7d7; --accent:#01427a; --warn:#fbe8ef; --warnfg:#0c0c0d; --warnline:#e14177; }
  @media (prefers-color-scheme: dark) { :root { --bg:#0c0c0d; --fg:#ffffff; --muted:#afafaf; --line:#32353a; --accent:#6dcffb; --warn:#2c141d; --warnfg:#ffffff; } }
  body { margin:0; background:var(--bg); color:var(--fg); font:16px/1.65 Inter, system-ui, sans-serif; }
  main { max-width:760px; margin:0 auto; padding:2rem 1rem 4rem; }
  nav a { margin-right:1rem; color:var(--accent); text-decoration:none; font-size:.9rem; }
  h1 { font-size:1.8rem; } h2 { font-size:1.2rem; margin-top:2rem; }
  table { border-collapse:collapse; width:100%; font-size:.9rem; display:block; overflow-x:auto; }
  th, td { border:1px solid var(--line); padding:.5rem .7rem; text-align:left; vertical-align:top; }
  a { color:var(--accent); } code { background:var(--line); padding:.1rem .3rem; border-radius:4px; }
  .draft { background:var(--warn); color:var(--warnfg); padding:.8rem 1rem; border-radius:8px; border-left:4px solid var(--warnline); margin:1rem 0; font-size:.9rem; }
  blockquote { border-left:3px solid var(--line); margin:1rem 0; padding:.1rem 1rem; color:var(--muted); }
</style>
</head>
<body><main>
<nav>${Object.entries(LEGAL_PAGES)
  .map(([slug, p]) => `<a href="/legal/${slug}">${escapeHtml(p.title)}</a>`)
  .join('')}</nav>
${config.legal.reviewed ? '' : '<p class="draft"><strong>Draft.</strong> This text has not been reviewed by a lawyer yet and must not be relied on.</p>'}
${body}
</main></body></html>`;

router.get('/', (req, res) => {
  const items = Object.entries(LEGAL_PAGES)
    .map(([slug, p]) => `<li><a href="/legal/${slug}">${escapeHtml(p.title)}</a></li>`)
    .join('');
  res.type('html').send(shell('Legal', `<h1>Legal</h1><ul>${items}</ul>`));
});

router.get('/:slug', (req, res, next) => {
  const page = loadPage(req.params.slug);
  if (!page) return next();
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.type('html').send(shell(page.title, marked.parse(fillTemplate(page.markdown), { async: false })));
});

export default router;
