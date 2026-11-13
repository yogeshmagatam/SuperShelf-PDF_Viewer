import React, { useState } from 'react';
import { ArrowRight, ArrowLeft } from 'lucide-react';
import { signupUser } from '../../lib/api';

const field =
  'w-full px-3.5 py-2.5 bg-raised border border-line-strong rounded-lg text-sm text-ink placeholder-muted focus:outline-none focus:border-cerulean transition';

/** Creates an organization and its first admin. Accepting the legal documents is recorded server-side. */
export default function SignupView({ onSignedUp, onBack }) {
  const [form, setForm] = useState({ name: '', email: '', organizationName: '', password: '' });
  const [accept, setAccept] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const set = key => e => setForm(f => ({ ...f, [key]: e.target.value }));

  const submit = async e => {
    e.preventDefault();
    setError('');
    if (form.password.length < 12) return setError('Use a password of at least 12 characters.');
    if (!accept) return setError('Please accept the Terms & Conditions and the Data Processing Addendum.');
    try {
      setBusy(true);
      onSignedUp(await signupUser({ ...form, acceptTerms: true }));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-canvas text-ink">
      <div className="w-full max-w-md">
        <div className="flex items-center gap-3 mb-6 justify-center">
          <div className="w-14 h-14 flex items-center justify-center">
            <img src="/logo.png" alt="SuperShelf" className="w-14 h-14 object-contain" />
          </div>
          <span className="font-bold text-xl tracking-tight">SuperShelf</span>
        </div>

        <div className="bg-panel border border-line rounded-xl p-6 shadow-2xl">
          <h1 className="text-lg font-semibold text-ink">Create your account</h1>
          <p className="text-xs text-body mt-1 mb-4">Start on the free plan. No card needed.</p>

          {error && (
            <div className="mb-3 p-3 rounded-lg bg-cerise/10 border border-cerise/30 text-danger text-xs">{error}</div>
          )}

          <form onSubmit={submit} className="space-y-3">
            <input className={field} placeholder="Your name" value={form.name} onChange={set('name')} required />
            <input
              className={field}
              type="email"
              placeholder="Work email"
              value={form.email}
              onChange={set('email')}
              required
              autoComplete="email"
            />
            <input
              className={field}
              placeholder="Company or organization name"
              value={form.organizationName}
              onChange={set('organizationName')}
              required
            />
            <input
              className={field}
              type="password"
              placeholder="Password (12+ characters)"
              value={form.password}
              onChange={set('password')}
              required
              autoComplete="new-password"
            />

            <label className="flex items-start gap-2.5 text-xs text-body leading-relaxed cursor-pointer">
              <input
                type="checkbox"
                checked={accept}
                onChange={e => setAccept(e.target.checked)}
                className="mt-0.5 accent-cerulean"
              />
              <span>
                I accept the{' '}
                <a href="/legal/terms" target="_blank" rel="noopener noreferrer" className="text-link underline">
                  Terms & Conditions
                </a>
                , the{' '}
                <a href="/legal/dpa" target="_blank" rel="noopener noreferrer" className="text-link underline">
                  Data Processing Addendum
                </a>{' '}
                and have read the{' '}
                <a href="/legal/privacy" target="_blank" rel="noopener noreferrer" className="text-link underline">
                  Privacy Policy
                </a>
                .
              </span>
            </label>

            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 bg-primary hover:bg-primary-hover disabled:opacity-50 text-on-primary font-medium text-sm rounded-lg flex items-center justify-center gap-2 transition"
            >
              {busy ? 'Creating account…' : 'Create account'}
              {!busy && <ArrowRight className="w-4 h-4" />}
            </button>
          </form>

          <button
            type="button"
            onClick={onBack}
            className="mt-4 flex items-center gap-1.5 text-xs text-body hover:text-ink mx-auto"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to sign in
          </button>
        </div>
      </div>
    </div>
  );
}
