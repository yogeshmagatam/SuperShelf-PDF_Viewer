import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Check,
  Code2,
  Eye,
  FileText,
  Globe,
  KeyRound,
  Layers,
  Lock,
  Menu,
  ShieldCheck,
  UserCheck,
  Webhook,
  X
} from 'lucide-react';
import { fetchAuthConfig } from '../../lib/api';

const NAV = [
  { href: '#features', label: 'Features' },
  { href: '#how', label: 'How it works' },
  { href: '#developers', label: 'Developers' },
  { href: '#privacy', label: 'Privacy' }
];

const FEATURES = [
  {
    icon: Lock,
    title: 'A viewer that protects the file',
    text: 'Pages are drawn to a canvas, never served as a raw PDF. Add watermarks, restrict downloads and printing, and limit which sites can show a document.'
  },
  {
    icon: UserCheck,
    title: 'Lead capture with consent',
    text: 'Ask for contact details before the next page. Every lead stores the consent it was given under, so you can show it later.'
  },
  {
    icon: Eye,
    title: 'See how readers engage',
    text: 'Pages viewed, time on each page and searches, per document, so you know which content actually gets read.'
  },
  {
    icon: Code2,
    title: 'Embed anywhere',
    text: 'One script tag or an iframe puts the viewer on your site, your LMS or your CMS. Snippets for HTML, React, Vue and more.'
  },
  {
    icon: Webhook,
    title: 'API and webhooks',
    text: 'Mint short-lived viewing tokens from your backend and get signed webhooks when a lead arrives or a document is ready.'
  },
  {
    icon: ShieldCheck,
    title: 'Privacy built in',
    text: 'Export all of an organization’s data, erase a reader on request, and rely on retention limits and an activity log.'
  }
];

const STEPS = [
  {
    title: 'Upload your PDFs',
    text: 'Drop in a document and choose who may read it, for how long, and whether readers must share their details first.'
  },
  {
    title: 'Embed the viewer',
    text: 'Copy the snippet into your site. Your server asks SuperShelf for a short-lived token for each reader.'
  },
  {
    title: 'Learn from every read',
    text: 'Follow engagement and new leads in the dashboard, or send them straight to your own tools.'
  }
];

const DOCS = [
  { name: 'Q4 security whitepaper', tag: 'Lead gate', views: 1284, bar: 'w-5/6' },
  { name: 'Partner onboarding guide', tag: 'Private', views: 642, bar: 'w-1/2' },
  { name: 'Product catalog 2027', tag: 'Public', views: 3190, bar: 'w-full' },
  { name: 'Investor update', tag: 'Private', views: 87, bar: 'w-1/12' }
];

function Logo({ className = '' }) {
  return (
    <a href="/" className={`flex items-center gap-2.5 ${className}`} aria-label="SuperShelf home">
      <span className="w-9 h-9 rounded-lg bg-regal text-white flex items-center justify-center">
        <Layers className="w-5 h-5" />
      </span>
      <span className="text-xl font-extrabold tracking-tight text-regal">SuperShelf</span>
    </a>
  );
}

/** A made-up product window, drawn in markup (decorative). */
function ProductMockup() {
  return (
    <div className="relative" aria-hidden="true">
      <div className="rounded-xl bg-white border border-line shadow-2xl overflow-hidden">
        <div className="flex items-center gap-1.5 px-4 py-2.5 border-b border-line bg-canvas">
          <span className="w-2.5 h-2.5 rounded-full bg-cerise" />
          <span className="w-2.5 h-2.5 rounded-full bg-malibu" />
          <span className="w-2.5 h-2.5 rounded-full bg-chalice" />
          <span className="ml-3 flex-1 h-5 rounded bg-white border border-line text-[10px] text-muted px-2 flex items-center">
            app.supershelf.example / documents
          </span>
        </div>
        <div className="bg-regal text-white px-5 py-3 flex items-center justify-between">
          <span className="text-sm font-semibold">Documents</span>
          <span className="text-[11px] bg-cerulean text-smoke font-semibold px-2.5 py-1 rounded">Upload</span>
        </div>
        <div className="divide-y divide-line">
          {DOCS.map(d => (
            <div key={d.name} className="px-5 py-3 flex items-center gap-4">
              <span className="w-8 h-8 rounded bg-raised text-regal flex items-center justify-center shrink-0">
                <FileText className="w-4 h-4" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-[13px] font-semibold text-ink truncate">{d.name}</div>
                <div className="mt-1.5 h-1.5 rounded-full bg-raised">
                  <div className={`h-full rounded-full bg-cerulean ${d.bar}`} />
                </div>
              </div>
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-malibu/25 text-regal">
                {d.tag}
              </span>
              <span className="text-xs text-body w-12 text-right tabular-nums">{d.views.toLocaleString()}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="absolute -bottom-6 -left-4 sm:-left-10 w-60 rounded-xl bg-white border border-line shadow-xl p-3.5 flex items-start gap-3">
        <span className="w-8 h-8 rounded-full bg-cerise/10 text-cerise flex items-center justify-center shrink-0">
          <UserCheck className="w-4 h-4" />
        </span>
        <div>
          <div className="text-xs font-bold text-ink">New lead captured</div>
          <div className="text-[11px] text-body">maria@acme.example</div>
          <div className="mt-1 text-[10px] text-regal font-semibold flex items-center gap-1">
            <Check className="w-3 h-3" /> Consent recorded
          </div>
        </div>
      </div>

      <div className="absolute -top-5 -right-2 sm:-right-6 rounded-full bg-white border border-line shadow-lg px-3.5 py-2 flex items-center gap-2 text-[11px] font-semibold text-regal">
        <KeyRound className="w-3.5 h-3.5 text-cerise" /> Token expires in 24 h
      </div>
    </div>
  );
}

export default function LandingPage({ onSignIn, onGetStarted }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [selfSignup, setSelfSignup] = useState(false);

  useEffect(() => {
    let live = true;
    fetchAuthConfig()
      .then(c => live && setSelfSignup(Boolean(c.selfSignup)))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  const start = selfSignup ? onGetStarted : onSignIn;
  const startLabel = selfSignup ? 'Get started free' : 'Sign in to your account';

  return (
    <div className="min-h-screen bg-white text-ink font-sans">
      {/* Top bar */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <Logo />
          <nav className="hidden lg:flex items-center gap-8" aria-label="Main">
            {NAV.map(n => (
              <a
                key={n.href}
                href={n.href}
                className="text-sm font-semibold text-regal hover:text-link-hover transition"
              >
                {n.label}
              </a>
            ))}
          </nav>
          <div className="flex items-center gap-3">
            <button
              onClick={onSignIn}
              className="hidden sm:block text-sm font-semibold text-regal hover:text-link-hover px-2"
            >
              Sign in
            </button>
            {selfSignup && (
              <button
                onClick={onGetStarted}
                className="hidden sm:block px-5 py-2.5 rounded bg-cerise hover:bg-cerise/90 text-white text-sm font-semibold transition"
              >
                Get started
              </button>
            )}
            <button
              className="lg:hidden p-2 rounded text-regal hover:bg-raised"
              onClick={() => setMenuOpen(o => !o)}
              aria-label={menuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={menuOpen}
            >
              {menuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>
          </div>
        </div>
        {menuOpen && (
          <div className="lg:hidden border-t border-line bg-white px-4 py-3 space-y-1">
            {NAV.map(n => (
              <a
                key={n.href}
                href={n.href}
                onClick={() => setMenuOpen(false)}
                className="block px-2 py-2 text-sm font-semibold text-regal"
              >
                {n.label}
              </a>
            ))}
            <button onClick={onSignIn} className="block px-2 py-2 text-sm font-semibold text-regal">
              Sign in
            </button>
          </div>
        )}
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden bg-canvas">
        <div
          className="hidden lg:block absolute inset-y-0 right-0 w-[48%] bg-cerulean"
          style={{ clipPath: 'polygon(28% 0, 100% 0, 100% 100%, 0 100%)' }}
          aria-hidden="true"
        />
        <div
          className="hidden lg:block absolute bottom-0 right-0 w-[30%] h-24 bg-malibu"
          style={{ clipPath: 'polygon(30% 0, 100% 0, 100% 100%, 0 100%)' }}
          aria-hidden="true"
        />
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 lg:py-24 grid lg:grid-cols-2 gap-16 items-center">
          <div>
            <span className="inline-block text-xs font-bold tracking-wider uppercase text-regal bg-malibu/30 px-3 py-1 rounded-full">
              Secure PDF sharing
            </span>
            <h1 className="mt-5 text-4xl sm:text-5xl font-extrabold leading-tight tracking-tight text-regal">
              Share documents with confidence. See who reads them.
            </h1>
            <p className="mt-6 text-lg leading-relaxed text-body max-w-xl">
              Put your PDFs in a protected viewer you can embed on any site, ask readers for their details with consent,
              and understand exactly how people engage with your content.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <button
                onClick={start}
                className="inline-flex items-center gap-2 px-7 py-3.5 rounded bg-cerise hover:bg-cerise/90 text-white font-semibold transition shadow-sm"
              >
                {startLabel} <ArrowRight className="w-4 h-4" />
              </button>
              <a
                href="#how"
                className="inline-flex items-center px-7 py-3.5 rounded border-2 border-regal text-regal font-semibold hover:bg-regal hover:text-white transition"
              >
                See how it works
              </a>
            </div>
            <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-body">
              {['Expiring signed links', 'Consent recorded with every lead', 'Export or erase your data'].map(t => (
                <li key={t} className="flex items-center gap-1.5">
                  <Check className="w-4 h-4 text-regal" /> {t}
                </li>
              ))}
            </ul>
          </div>
          <div className="lg:pl-8 pb-8">
            <ProductMockup />
          </div>
        </div>
      </section>

      {/* Features */}
      <section id="features" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20 scroll-mt-16">
        <div className="max-w-2xl">
          <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-regal">
            Everything you need to share documents safely
          </h2>
          <p className="mt-4 text-lg text-body">
            From the first upload to the lead that arrives in your inbox, each step is controlled and recorded.
          </p>
        </div>
        <div className="mt-12 grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {FEATURES.map(f => (
            <div
              key={f.title}
              className="rounded-xl border border-line bg-white p-6 hover:shadow-lg hover:border-line-strong transition"
            >
              <span className="w-11 h-11 rounded-lg bg-regal text-white flex items-center justify-center">
                <f.icon className="w-5 h-5" />
              </span>
              <h3 className="mt-5 text-lg font-bold text-regal">{f.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-body">{f.text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* How it works */}
      <section id="how" className="bg-canvas scroll-mt-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20">
          <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-regal">How it works</h2>
          <div className="mt-12 grid md:grid-cols-3 gap-10">
            {STEPS.map((s, i) => (
              <div key={s.title} className="relative">
                <span className="w-12 h-12 rounded-full bg-cerulean text-smoke text-xl font-extrabold flex items-center justify-center">
                  {i + 1}
                </span>
                <h3 className="mt-5 text-xl font-bold text-regal">{s.title}</h3>
                <p className="mt-2 text-body leading-relaxed">{s.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Developers */}
      <section id="developers" className="bg-regal text-white scroll-mt-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20 grid lg:grid-cols-2 gap-12 items-center">
          <div>
            <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight">Built for developers</h2>
            <p className="mt-4 text-lg text-white/80 leading-relaxed">
              Your backend decides who may read what. Ask the API for a short-lived token with an API key, pass it to
              the viewer, and revoke a key whenever you need to. Keys carry scopes, so an integration only gets the
              access it needs.
            </p>
            <ul className="mt-6 space-y-2 text-white/90">
              {[
                'Scoped API keys you can revoke',
                'Tokens that name one document and expire',
                'Signed webhooks with retries'
              ].map(t => (
                <li key={t} className="flex items-center gap-2">
                  <Check className="w-4 h-4 text-malibu" /> {t}
                </li>
              ))}
            </ul>
          </div>
          <pre className="rounded-xl bg-smoke text-malibu text-[13px] leading-relaxed p-6 overflow-x-auto font-mono shadow-2xl">
            {`curl -X POST "$SUPERSHELF_URL/api/v1/tokens/generate" \\
  -H "Content-Type: application/json" \\
  -H "X-API-Key: $SUPERSHELF_API_KEY" \\
  -d '{
    "documentId": "doc_123",
    "expiresInSeconds": 3600,
    "allowDownload": false
  }'`}
          </pre>
        </div>
      </section>

      {/* Privacy */}
      <section id="privacy" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20 scroll-mt-16">
        <div className="grid lg:grid-cols-2 gap-12 items-center">
          <div>
            <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-regal">
              Respect for your readers’ data
            </h2>
            <p className="mt-4 text-lg text-body leading-relaxed">
              Leads are personal data. SuperShelf records consent with each one, lets you export everything an
              organization holds, erases a reader on request, and deletes old analytics automatically.
            </p>
            <div className="mt-6 flex flex-wrap gap-3 text-sm font-semibold">
              <a href="/legal/privacy" className="text-regal underline underline-offset-4 hover:text-link-hover">
                Privacy Policy
              </a>
              <a href="/legal/terms" className="text-regal underline underline-offset-4 hover:text-link-hover">
                Terms of Service
              </a>
              <a href="/legal/dpa" className="text-regal underline underline-offset-4 hover:text-link-hover">
                Data Processing Addendum
              </a>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            {[
              { icon: Globe, t: 'GDPR and DPDP ready', d: 'Consent, access, erasure' },
              { icon: Lock, t: 'Private by default', d: 'Documents need a token' },
              { icon: FileText, t: 'Full data export', d: 'One ZIP per organization' },
              { icon: ShieldCheck, t: 'Activity log', d: 'Who did what, and when' }
            ].map(i => (
              <div key={i.t} className="rounded-xl bg-canvas border border-line p-5">
                <i.icon className="w-6 h-6 text-regal" />
                <div className="mt-3 font-bold text-regal text-sm">{i.t}</div>
                <div className="text-xs text-body mt-1">{i.d}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Final call to action */}
      <section className="bg-canvas">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-16 text-center">
          <h2 className="text-3xl font-extrabold tracking-tight text-regal">Ready to share your first document?</h2>
          <p className="mt-3 text-lg text-body">Upload a PDF, embed the viewer, and watch the first reader arrive.</p>
          <button
            onClick={start}
            className="mt-8 inline-flex items-center gap-2 px-8 py-3.5 rounded bg-cerise hover:bg-cerise/90 text-white font-semibold transition"
          >
            {startLabel} <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-white border-t border-line">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 flex flex-col md:flex-row items-center justify-between gap-6">
          <Logo />
          <nav className="flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm text-body" aria-label="Footer">
            <a href="/legal/privacy" className="hover:text-regal">
              Privacy
            </a>
            <a href="/legal/terms" className="hover:text-regal">
              Terms
            </a>
            <a href="/legal/dpa" className="hover:text-regal">
              DPA
            </a>
            <a href="/legal/subprocessors" className="hover:text-regal">
              Sub-processors
            </a>
            <a href="/api/docs" className="hover:text-regal">
              API reference
            </a>
            <button onClick={onSignIn} className="hover:text-regal">
              Sign in
            </button>
          </nav>
          <p className="text-xs text-muted">© {new Date().getFullYear()} SuperShelf</p>
        </div>
      </footer>
    </div>
  );
}
