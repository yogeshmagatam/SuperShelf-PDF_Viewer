import React, { useState, useEffect } from 'react';
import {
  Lock,
  Mail,
  Eye,
  EyeOff,
  ArrowLeft,
  ArrowRight,
  ShieldCheck,
  CheckCircle2,
  AlertCircle
} from 'lucide-react';
import { loginUser, fetchAuthConfig } from '../../lib/api';
import SignupView from './SignupView';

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
            <div className="inline-flex items-center justify-center mb-3">
              <img src="/logo.png" alt="SuperShelf" className="w-16 h-16 object-contain" />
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
    </div>
  );
}
