import React, { useEffect } from 'react';
import { X, ExternalLink, ShieldCheck, FileText, CheckCircle2, Mail, Phone, MapPin } from 'lucide-react';

export default function LegalModal({ isOpen, onClose, activeDoc = 'privacy', onSelectDoc }) {
  useEffect(() => {
    const handleKeyDown = e => {
      if (e.key === 'Escape') onClose();
    };
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
      document.body.style.overflow = 'hidden';
    }
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = 'unset';
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/60 backdrop-blur-sm animate-fade-in">
      <div
        className="relative w-full max-w-4xl bg-white border border-line rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh] animate-scale-up"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-line bg-sunken flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <img src="/logo.png" alt="SuperTeacher" className="w-8 h-8 object-contain" />
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onSelectDoc('privacy')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
                  activeDoc === 'privacy'
                    ? 'bg-primary text-on-primary shadow-sm'
                    : 'text-body hover:text-ink hover:bg-raised'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Privacy Policy</span>
              </button>
              <button
                type="button"
                onClick={() => onSelectDoc('terms')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
                  activeDoc === 'terms'
                    ? 'bg-primary text-on-primary shadow-sm'
                    : 'text-body hover:text-ink hover:bg-raised'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Terms & Conditions</span>
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <a
              href={`/legal/${activeDoc}`}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-line text-xs font-medium text-body hover:text-ink hover:bg-raised transition"
              title="Open full document in a standalone page"
            >
              <span>Open in new tab</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-body hover:text-ink hover:bg-raised transition"
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Document Content */}
        <div className="p-6 sm:p-8 overflow-y-auto space-y-6 text-sm text-body leading-relaxed">
          {activeDoc === 'privacy' ? (
            <div className="space-y-6">
              <div className="border-b border-line pb-4">
                <span className="text-[11px] font-bold text-ink uppercase tracking-wider">
                  SuperTeacher Legal Documentation
                </span>
                <h1 className="text-2xl font-bold text-ink mt-1">Privacy Policy</h1>
                <p className="text-xs text-muted mt-1">
                  Version 2026-11-13 · SuperTeacher · Effective Date: November 2026
                </p>
              </div>

              <div className="p-4 rounded-xl bg-sunken border border-line flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" />
                <div className="text-xs text-body leading-relaxed">
                  <strong className="text-ink">Executive Summary:</strong> We protect and never sell your personal data.
                  PDF documents viewed on SuperTeacher are rendered to protected canvases and never exposed as raw
                  files. Reader metrics and lead consent are encrypted in transit and at rest in compliance with the
                  Digital Personal Data Protection (DPDP) Act, 2023.
                </div>
              </div>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-ink">1. Information We Collect</h2>
                <p>
                  SuperTeacher collects information to operate our secure PDF viewing, document management, and
                  engagement analytics platform:
                </p>
                <ul className="list-disc pl-5 space-y-1.5">
                  <li>
                    <strong className="text-ink">Account & Administrative Data:</strong> Name, work email address,
                    encrypted password credentials, and organization name when administrators or educators register.
                  </li>
                  <li>
                    <strong className="text-ink">Reader Engagement Data:</strong> Pages rendered, read duration, search
                    queries within the viewer, and coarse device metadata (e.g. desktop vs mobile) collected to provide
                    engagement insights without cross-site tracking.
                  </li>
                  <li>
                    <strong className="text-ink">Lead Gate Submissions:</strong> Contact information submitted by
                    readers when reading gated documents, along with explicit affirmative consent timestamps.
                  </li>
                </ul>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-ink">2. How We Use Data & Legal Basis</h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border border-line rounded-lg overflow-hidden">
                    <thead className="bg-sunken text-ink">
                      <tr>
                        <th className="p-2.5 border-b border-line">Purpose</th>
                        <th className="p-2.5 border-b border-line">Data Processed</th>
                        <th className="p-2.5 border-b border-line">Legal Basis (DPDP Act / GDPR)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      <tr>
                        <td className="p-2.5">Providing secure PDF hosting & tokenized viewer</td>
                        <td className="p-2.5">Uploaded documents, reader session IDs</td>
                        <td className="p-2.5">Contractual performance</td>
                      </tr>
                      <tr>
                        <td className="p-2.5">Reader lead capture & document gating</td>
                        <td className="p-2.5">Reader name, email, verified consent</td>
                        <td className="p-2.5">Explicit consent</td>
                      </tr>
                      <tr>
                        <td className="p-2.5">DRM protection, abuse monitoring & rate limits</td>
                        <td className="p-2.5">IP address, audit logs, user-agent</td>
                        <td className="p-2.5">Legitimate security interests</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-ink">3. Data Retention & Erasure</h2>
                <p>
                  We store data strictly for the duration necessary to deliver our services. Engagement analytics are
                  retained for up to 730 days. Customers maintain full control over uploaded documents and lead records
                  with single-click instantaneous erasure capabilities in the dashboard.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-ink">4. Your Data Rights</h2>
                <p>
                  Under applicable data protection laws including the DPDP Act 2023, you have the right to access,
                  correct, update, or request complete erasure of your personal data. To exercise your rights, contact
                  our Grievance Officer using the details below.
                </p>
              </section>

              <section className="p-4 rounded-xl border border-line bg-sunken space-y-2">
                <h2 className="text-sm font-bold text-ink">5. Contact Information & Grievance Officer</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <div className="font-semibold text-ink">SuperTeacher</div>
                    <div className="flex items-start gap-1.5 mt-1 text-body">
                      <MapPin className="w-3.5 h-3.5 text-primary shrink-0 mt-0.5" />
                      <span>203, 2nd floor, SM Plaza, Anupuram Colony, AS Rao Nagar, Secunderabad 500062</span>
                    </div>
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center gap-1.5 text-body">
                      <Mail className="w-3.5 h-3.5 text-primary" />
                      <span>
                        Email:{' '}
                        <a href="mailto:connect@superteacher.in" className="text-ink font-semibold underline">
                          connect@superteacher.in
                        </a>
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 text-body">
                      <Phone className="w-3.5 h-3.5 text-primary" />
                      <span>
                        Phone:{' '}
                        <a href="tel:18001237765" className="text-ink font-semibold underline">
                          18001237765
                        </a>
                      </span>
                    </div>
                    <div className="text-[11px] text-muted pt-1">Grievance Officer: connect@superteacher.in</div>
                  </div>
                </div>
              </section>
            </div>
          ) : (
            <div className="space-y-6">
              <div className="border-b border-line pb-4">
                <span className="text-[11px] font-bold text-ink uppercase tracking-wider">
                  SuperTeacher Legal Documentation
                </span>
                <h1 className="text-2xl font-bold text-ink mt-1">Terms & Conditions</h1>
                <p className="text-xs text-muted mt-1">
                  Version 2026-11-13 · SuperTeacher · Effective Date: November 2026
                </p>
              </div>

              <div className="p-4 rounded-xl bg-sunken border border-line flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" />
                <div className="text-xs text-body leading-relaxed">
                  <strong className="text-ink">Welcome to SuperTeacher:</strong> By creating an account, uploading
                  documents, or integrating the SuperTeacher viewer SDK, you agree to these Terms & Conditions. Please
                  read them carefully.
                </div>
              </div>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-ink">1. The Service</h2>
                <p>
                  SuperTeacher provides a multi-tenant cloud platform for secure PDF hosting, canvas-based DRM viewing,
                  embeddable viewer widgets, reader lead gating, and engagement analytics.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-ink">2. Account & Security Responsibilities</h2>
                <p>
                  You are responsible for maintaining the confidentiality of your account credentials, API keys, and
                  webhook signing secrets. Any activity conducted under your organization's credentials is your
                  responsibility.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-ink">3. Intellectual Property & Your Content</h2>
                <ul className="list-disc pl-5 space-y-1.5">
                  <li>
                    <strong className="text-ink">You Retain Ownership:</strong> You retain complete intellectual
                    property ownership over all documents, presentations, and materials you upload.
                  </li>
                  <li>
                    <strong className="text-ink">License to Host:</strong> You grant SuperTeacher only the technical
                    rights necessary to securely host, encrypt, convert, and render documents to authorized viewers.
                  </li>
                  <li>
                    <strong className="text-ink">SuperTeacher IP:</strong> SuperTeacher owns all rights, title, and
                    interest in the viewer technology, embed SDKs, brand assets, and platform software.
                  </li>
                </ul>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-ink">4. Acceptable Use Policy</h2>
                <p>
                  Users agree not to upload harmful, infringing, or malicious content, nor attempt to reverse-engineer,
                  scrape, or bypass viewer DRM controls, rate limiting, or domain whitelists.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="text-base font-bold text-ink">5. Governing Law & Jurisdiction</h2>
                <p>
                  These terms are governed by and construed in accordance with the laws of India. Any disputes arising
                  out of or relating to these terms shall be subject to the exclusive jurisdiction of the courts located
                  in Secunderabad, Telangana.
                </p>
              </section>

              <section className="p-4 rounded-xl border border-line bg-sunken space-y-2">
                <h2 className="text-sm font-bold text-ink">6. Support & Inquiries</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <div className="font-semibold text-ink">SuperTeacher</div>
                    <div className="flex items-start gap-1.5 mt-1 text-body">
                      <MapPin className="w-3.5 h-3.5 text-primary shrink-0 mt-0.5" />
                      <span>203, 2nd floor, SM Plaza, Anupuram Colony, AS Rao Nagar, Secunderabad 500062</span>
                    </div>
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center gap-1.5 text-body">
                      <Mail className="w-3.5 h-3.5 text-primary" />
                      <span>
                        Email:{' '}
                        <a href="mailto:connect@superteacher.in" className="text-ink font-semibold underline">
                          connect@superteacher.in
                        </a>
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 text-body">
                      <Phone className="w-3.5 h-3.5 text-primary" />
                      <span>
                        Toll-Free:{' '}
                        <a href="tel:18001237765" className="text-ink font-semibold underline">
                          18001237765
                        </a>
                      </span>
                    </div>
                  </div>
                </div>
              </section>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-line bg-canvas flex items-center justify-between">
          <span className="text-xs text-muted">SuperTeacher · All rights reserved</span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-primary hover:bg-primary-hover text-on-primary text-xs font-semibold transition"
          >
            I Understand
          </button>
        </div>
      </div>
    </div>
  );
}
