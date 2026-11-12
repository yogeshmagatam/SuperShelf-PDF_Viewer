import React, { useState } from 'react';
import { Lock, CheckCircle2, ArrowRight } from 'lucide-react';
import { submitLead } from '../../lib/api';

export default function LeadCaptureGate({ documentId, leadGateConfig = {}, currentPage = 1, onUnlocked }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [company, setCompany] = useState('');
  const [role, setRole] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [consent, setConsent] = useState(false);

  const title = leadGateConfig.title || 'Unlock Full Document';
  const description = leadGateConfig.description || 'Please provide your work email to access the complete document.';
  const buttonText = leadGateConfig.buttonText || 'Continue Reading';
  const requireCompany = leadGateConfig.requireCompany !== false;

  const handleSubmit = async e => {
    e.preventDefault();
    setError('');

    if (!email || !email.includes('@')) {
      setError('Please enter a valid business email.');
      return;
    }

    if (requireCompany && !company.trim()) {
      setError('Please enter your company name.');
      return;
    }

    if (!consent) {
      setError('Please tick the box to agree before continuing.');
      return;
    }

    try {
      setSubmitting(true);
      const lead = await submitLead({
        documentId,
        name: name.trim() || email.split('@')[0],
        email: email.trim(),
        company: company.trim(),
        role: role.trim(),
        page: currentPage,
        consent: true
      });

      setSubmitted(true);
      setTimeout(() => {
        if (onUnlocked) {
          onUnlocked(lead);
        }
      }, 600);
    } catch (err) {
      setError(err.message || 'Submission failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center p-4 bg-black/80 animate-fade-in">
      <div className="relative w-full max-w-md bg-[#11141c] border border-[#1e2433] rounded-xl p-6 sm:p-8 shadow-2xl text-slate-100 overflow-hidden">
        {submitted ? (
          <div className="py-8 text-center space-y-4 animate-scale-up">
            <div className="w-14 h-14 mx-auto rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <h3 className="text-xl font-bold text-white">Access Granted</h3>
            <p className="text-sm text-slate-400">Thank you! Loading full document...</p>
          </div>
        ) : (
          <>
            <div className="flex items-center gap-3 mb-4">
              <div className="p-2 rounded-lg bg-[#161a25] text-indigo-400 border border-[#232b3d]">
                <Lock className="w-5 h-5" />
              </div>
              <div>
                <span className="text-xs uppercase tracking-wider font-medium text-slate-400">Gated Access</span>
                <h3 className="text-lg font-semibold text-white leading-tight">{title}</h3>
              </div>
            </div>

            <p className="text-sm text-slate-300 mb-6 leading-relaxed">{description}</p>

            {error && (
              <div className="mb-4 p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 text-xs">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">Full Name</label>
                <input
                  type="text"
                  placeholder="Alex Morgan"
                  value={name}
                  onChange={e => setName(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-[#161a25] border border-[#232b3d] rounded-lg text-sm text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500 transition"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  Work Email <span className="text-indigo-400">*</span>
                </label>
                <input
                  type="email"
                  required
                  placeholder="alex@company.com"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-[#161a25] border border-[#232b3d] rounded-lg text-sm text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500 transition"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Company {requireCompany && <span className="text-indigo-400">*</span>}
                  </label>
                  <input
                    type="text"
                    required={requireCompany}
                    placeholder="Acme Corp"
                    value={company}
                    onChange={e => setCompany(e.target.value)}
                    className="w-full px-3 py-2 bg-[#161a25] border border-[#232b3d] rounded-lg text-sm text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500 transition"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">Role / Title</label>
                  <input
                    type="text"
                    placeholder="CTO / Engineer"
                    value={role}
                    onChange={e => setRole(e.target.value)}
                    className="w-full px-3 py-2 bg-[#161a25] border border-[#232b3d] rounded-lg text-sm text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500 transition"
                  />
                </div>
              </div>

              <label className="flex items-start gap-2.5 text-[11px] text-slate-400 leading-relaxed cursor-pointer">
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={e => setConsent(e.target.checked)}
                  className="mt-0.5 accent-indigo-500"
                />
                <span>
                  I agree to share these details with the owner of this document, who may contact me about it. I can ask
                  them to delete my data at any time. See the{' '}
                  <a
                    href="/legal/privacy"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-indigo-400 underline"
                  >
                    Privacy Policy
                  </a>
                  .
                </span>
              </label>

              <button
                type="submit"
                disabled={submitting}
                className="w-full mt-2 py-2.5 px-4 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-medium text-sm rounded-lg flex items-center justify-center gap-2 transition"
              >
                {submitting ? (
                  <span className="inline-block w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                ) : (
                  <>
                    <span>{buttonText}</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>

            <p className="mt-4 text-[11px] text-center text-slate-500">
              Instant verification powered by SuperShelf Lead Engine.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
