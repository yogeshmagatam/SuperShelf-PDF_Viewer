import React, { useState, useEffect } from 'react';
import {
  Layers,
  Lock,
  Mail,
  Eye,
  EyeOff,
  ArrowLeft,
  ArrowRight,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  X
} from 'lucide-react';
import { loginUser, loginWithGoogle, fetchAuthConfig } from '../../lib/api';
import SignupView from './SignupView';

const GOOGLE_CLIENT_ID = '691765905759-t4cvf8fn5p0o1ukasn4gbuu5n9e77qfr.apps.googleusercontent.com';

export default function LoginView({ onLoginSuccess, initialMode = 'login', onBack = null }) {
  // Form Fields
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);

  // Sign-in or create-account mode (the latter only when the server allows self-service sign-up)
  const [mode, setMode] = useState(initialMode);
  const [selfSignup, setSelfSignup] = useState(false);
  useEffect(() => {
    fetchAuthConfig().then(c => {
      setSelfSignup(Boolean(c.selfSignup));
      if (!c.selfSignup) setMode('login');
    });
  }, []);

  // Loading & Error States
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Google OAuth State
  const [showGoogleModal, setShowGoogleModal] = useState(false);
  const [customClientId, setCustomClientId] = useState(() => {
    try {
      return (
        localStorage.getItem('supershelf_google_client_id') ||
        import.meta.env?.VITE_GOOGLE_CLIENT_ID ||
        GOOGLE_CLIENT_ID
      );
    } catch (_) {
      return GOOGLE_CLIENT_ID;
    }
  });

  // Preload Google Identity Services (GIS) SDK dynamically if not already in document
  useEffect(() => {
    if (!document.getElementById('google-gsi-script')) {
      const script = document.createElement('script');
      script.id = 'google-gsi-script';
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.defer = true;
      document.body.appendChild(script);
    }
  }, []);

  // Google OAuth 2.0 Flow Trigger for the "Sign in with Google Account" Button
  const handleGoogleSignIn = () => {
    setError('');
    const effectiveClientId = customClientId.trim() || import.meta.env?.VITE_GOOGLE_CLIENT_ID || GOOGLE_CLIENT_ID;

    if (typeof window !== 'undefined' && window.google?.accounts?.id) {
      try {
        setLoading(true);

        window.google.accounts.id.initialize({
          client_id: effectiveClientId,
          callback: async response => {
            if (!response.credential) {
              setLoading(false);
              setError('No Google credential returned.');
              return;
            }

            try {
              const res = await loginWithGoogle({ credential: response.credential, rememberMe });
              if (res.success && res.user) {
                setSuccessMsg(`Signed in as ${res.user.email}! Redirecting...`);
                setTimeout(() => {
                  onLoginSuccess(res.user);
                }, 400);
              } else {
                throw new Error(res.error || 'Google sign-in could not be completed.');
              }
            } catch (authErr) {
              setError(authErr.message || 'Google sign-in failed');
            } finally {
              setLoading(false);
            }
          }
        });

        window.google.accounts.id.prompt(notification => {
          if (notification.isNotDisplayed() || notification.isSkippedMoment()) {
            setLoading(false);
            setShowGoogleModal(true);
          }
        });
        return;
      } catch (err) {
        setLoading(false);
        console.warn('Google OAuth initialization notice:', err);
        setShowGoogleModal(true);
      }
    } else {
      setShowGoogleModal(true);
    }
  };

  // Submit Handler: Sign In
  const handleSubmit = async e => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    if (!email || !password) {
      setError('Please provide your email address and password.');
      return;
    }

    try {
      setLoading(true);
      const res = await loginUser(email, password, rememberMe);
      if (res.success && res.user) {
        onLoginSuccess(res.user);
      } else {
        throw new Error('Authentication failed');
      }
    } catch (err) {
      setError(err.message || 'Login failed. Please check your credentials.');
    } finally {
      setLoading(false);
    }
  };

  if (mode === 'signup') {
    return <SignupView onSignedUp={onLoginSuccess} onBack={() => setMode('login')} />;
  }

  return (
    <div className="min-h-screen w-full bg-canvas flex flex-col justify-center items-center px-4 sm:px-6 lg:px-8 relative font-sans text-ink">
      {onBack && (
        <button
          onClick={onBack}
          className="absolute top-5 left-4 sm:left-6 flex items-center gap-1.5 text-sm font-medium text-body hover:text-link transition"
        >
          <ArrowLeft className="w-4 h-4" /> Back to home
        </button>
      )}
      {/* Main Sign In Card */}
      <div className="relative w-full max-w-sm my-8 z-10">
        <div className="bg-panel p-7 sm:p-8 rounded-xl border border-line shadow-md">
          {/* Top Brand Header */}
          <div className="text-center mb-6">
            <div className="inline-flex items-center justify-center w-11 h-11 rounded-lg bg-primary text-on-primary shadow-sm mb-3">
              <Layers className="w-5 h-5" />
            </div>

            <h1 className="text-xl font-bold text-ink tracking-tight">SuperShelf Cloud</h1>
            <p className="text-xs text-body mt-1">Sign in to manage your documents and viewer tokens</p>
          </div>

          {/* Error Notice */}
          {error && (
            <div className="mb-4 p-3 rounded-lg bg-cerise/10 border border-cerise/30 text-danger text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-danger" />
              <div className="leading-relaxed flex-1">{error}</div>
            </div>
          )}

          {/* Success Notice */}
          {successMsg && (
            <div className="mb-4 p-3 rounded-lg bg-cerulean/20 border border-cerulean/20 text-link text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-link" />
              <div className="leading-relaxed">{successMsg}</div>
            </div>
          )}

          {/* Google Sign In OAuth Button */}
          <div className="mb-4">
            <button
              type="button"
              id="btn-google-oauth-signin"
              onClick={handleGoogleSignIn}
              disabled={loading}
              className="w-full py-2 px-3 rounded-lg border border-line-strong bg-raised hover:bg-line text-ink text-xs font-medium flex items-center justify-center gap-2.5 transition duration-150 disabled:opacity-50 cursor-pointer"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                />
              </svg>
              <span>Continue with Google</span>
            </button>
          </div>

          <div className="relative flex items-center justify-center my-4">
            <div className="border-t border-line w-full" />
            <span className="bg-panel px-2.5 text-[10px] font-medium text-muted uppercase tracking-wider">or</span>
            <div className="border-t border-line w-full" />
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-3.5">
            {/* Email Field */}
            <div>
              <label className="block text-xs font-medium text-body mb-1">Email</label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-muted">
                  <Mail className="w-3.5 h-3.5" />
                </div>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full pl-9 pr-3 py-2 bg-sunken border border-line-strong rounded-lg text-xs text-ink placeholder-muted focus:outline-none focus:border-cerulean transition"
                />
              </div>
            </div>

            {/* Password Field */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-medium text-body">Password</label>
              </div>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-muted">
                  <Lock className="w-3.5 h-3.5" />
                </div>
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="w-full pl-9 pr-9 py-2 bg-sunken border border-line-strong rounded-lg text-xs text-ink placeholder-muted focus:outline-none focus:border-cerulean transition"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 pr-3 flex items-center text-muted hover:text-body transition"
                >
                  {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            {/* Remember Me */}
            <div className="flex items-center justify-between pt-1">
              <label className="flex items-center gap-2 cursor-pointer text-xs text-body select-none">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={e => setRememberMe(e.target.checked)}
                  className="w-3.5 h-3.5 rounded bg-sunken border-line-strong text-link focus:ring-0"
                />
                <span>Remember me</span>
              </label>
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={loading}
              className="w-full py-2 px-4 mt-1 rounded-lg bg-primary hover:bg-primary-hover text-on-primary font-medium text-xs shadow-sm flex items-center justify-center gap-1.5 transition disabled:opacity-50"
            >
              {loading ? (
                <>
                  <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>Signing in...</span>
                </>
              ) : (
                <>
                  <span>Sign In</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </>
              )}
            </button>
          </form>

          {selfSignup && (
            <p className="mt-4 text-center text-xs text-body">
              New to SuperShelf?{' '}
              <button
                type="button"
                onClick={() => setMode('signup')}
                className="text-link hover:text-link-hover underline"
              >
                Create an account
              </button>
            </p>
          )}
        </div>

        {/* Bottom Trust Note */}
        <div className="mt-4 flex items-center justify-center gap-1.5 text-[11px] text-muted">
          <ShieldCheck className="w-3.5 h-3.5 text-body" />
          <span>SuperShelf Encrypted Session</span>
        </div>
      </div>

      {/* Google OAuth Configuration & Guidance Modal */}
      {showGoogleModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 animate-fade-in">
          <div className="relative w-full max-w-md bg-panel border border-line rounded-xl shadow-2xl p-6 text-ink">
            <div className="flex items-center justify-between pb-3 border-b border-line mb-4">
              <div className="flex items-center gap-2.5">
                <svg className="w-5 h-5" viewBox="0 0 24 24">
                  <path
                    fill="#4285F4"
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                  />
                </svg>
                <h3 className="font-semibold text-sm text-ink">Google Sign-In Setup</h3>
              </div>
              <button
                onClick={() => setShowGoogleModal(false)}
                className="p-1 rounded-lg text-body hover:text-ink hover:bg-raised transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-body mb-4 leading-relaxed">
              To use verified Google Sign-In, ensure your Google Cloud OAuth Client ID is registered with your current
              origin.
            </p>

            {/* Origin Helper Alert */}
            <div className="p-3 mb-4 rounded-lg bg-sunken border border-line text-body text-xs text-left">
              <div className="font-medium flex items-center gap-1.5 mb-1 text-ink">
                <span>Authorized JavaScript Origin</span>
              </div>
              <p className="text-[11px] text-body leading-relaxed mb-2">
                Add this URI to <strong className="text-ink">Authorized JavaScript origins</strong> in your Google Cloud
                Console:
              </p>
              <div className="flex items-center justify-between gap-2 p-1.5 bg-canvas rounded-lg border border-line font-mono text-[11px] text-ink select-all">
                <span className="truncate">
                  {typeof window !== 'undefined' ? window.location.origin : 'http://localhost:5173'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (navigator.clipboard) {
                      navigator.clipboard.writeText(window.location.origin);
                      alert(`Copied "${window.location.origin}" to clipboard!`);
                    }
                  }}
                  className="px-2 py-0.5 bg-raised hover:bg-line border border-line-strong text-[10px] rounded text-ink shrink-0"
                >
                  Copy URI
                </button>
              </div>
            </div>

            {/* Configure Client ID */}
            <div className="space-y-3">
              <div>
                <label className="block text-[11px] font-medium text-body mb-1.5">Google OAuth Client ID:</label>
                <input
                  type="text"
                  placeholder="xxxx.apps.googleusercontent.com"
                  value={customClientId}
                  onChange={e => setCustomClientId(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-raised border border-line-strong rounded-lg text-xs text-ink placeholder-muted focus:outline-none focus:border-cerulean"
                />
              </div>

              <div className="flex gap-2 justify-end pt-2">
                <button
                  type="button"
                  onClick={() => setShowGoogleModal(false)}
                  className="px-3 py-1.5 text-xs text-body hover:text-ink"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => {
                    try {
                      localStorage.setItem('supershelf_google_client_id', customClientId.trim());
                      alert('Google Client ID saved to local settings.');
                      setShowGoogleModal(false);
                    } catch (_) {}
                  }}
                  className="px-4 py-2 bg-primary hover:bg-primary-hover text-on-primary text-xs font-medium rounded-lg transition"
                >
                  Save Settings
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
