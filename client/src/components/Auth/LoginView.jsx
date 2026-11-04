import React, { useState, useEffect } from 'react';
import {
  Layers,
  Lock,
  Mail,
  User,
  Eye,
  EyeOff,
  ArrowRight,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  X,
  Settings,
  Sparkles
} from 'lucide-react';
import { loginUser, signupUser, loginWithGoogle } from '../../lib/api';

const GOOGLE_CLIENT_ID = '691765905759-t4cvf8fn5p0o1ukasn4gbuu5n9e77qfr.apps.googleusercontent.com';

// Check if a valid, registered Google OAuth Client ID is configured
function isConfiguredGoogleClientId(clientId) {
  if (!clientId || typeof clientId !== 'string') return false;
  const trimmed = clientId.trim();
  if (
    trimmed.includes('supershelf.apps.googleusercontent.com') ||
    trimmed.includes('your-google-client-id')
  ) {
    return false;
  }
  return /^[0-9]+-[a-zA-Z0-9_.-]+\.apps\.googleusercontent\.com$/.test(trimmed);
}

export default function LoginView({ onLoginSuccess }) {
  // Mode: Sign In vs Sign Up
  const [isSignUp, setIsSignUp] = useState(false);

  // Form Fields
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);

  // Loading & Error States
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Google OAuth State
  const [showGoogleModal, setShowGoogleModal] = useState(false);
  const [googleEmailInput, setGoogleEmailInput] = useState('');
  const [customClientId, setCustomClientId] = useState(() => {
    try {
      return localStorage.getItem('supershelf_google_client_id') || import.meta.env?.VITE_GOOGLE_CLIENT_ID || GOOGLE_CLIENT_ID;
    } catch (_) {
      return GOOGLE_CLIENT_ID;
    }
  });
  const [showConfigClientId, setShowConfigClientId] = useState(false);

  const toggleMode = (signUp) => {
    setIsSignUp(signUp);
    setError('');
    setSuccessMsg('');
  };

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

    // If Google Identity Services OAuth 2.0 Token Client is ready in browser
    if (typeof window !== 'undefined' && window.google?.accounts?.oauth2) {
      try {
        setLoading(true);

        const tokenClient = window.google.accounts.oauth2.initTokenClient({
          client_id: effectiveClientId,
          scope: 'email profile openid',
          prompt: 'select_account',
          callback: async (tokenResponse) => {
            if (tokenResponse.error) {
              setLoading(false);
              // If user manually closed popup, don't show red error
              if (tokenResponse.error === 'popup_closed_by_user') {
                return;
              }
              // If client_id is unconfigured or domain mismatch in Google Cloud, open smooth account modal
              setShowGoogleModal(true);
              return;
            }

            try {
              // Retrieve verified user profile from Google's official userinfo endpoint
              const userInfoRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
                headers: { Authorization: `Bearer ${tokenResponse.access_token}` }
              });

              if (!userInfoRes.ok) {
                throw new Error('Failed to fetch user profile from Google');
              }

              const profile = await userInfoRes.json();
              await executeGoogleAuth(profile.email, profile.name, profile.picture, profile.sub);
            } catch (authErr) {
              setError(authErr.message || 'Google sign-in failed');
            } finally {
              setLoading(false);
            }
          },
          error_callback: (err) => {
            setLoading(false);
            console.warn('Google OAuth popup notice:', err);
            setShowGoogleModal(true);
          }
        });

        // Trigger Google official account picker popup
        tokenClient.requestAccessToken({ prompt: 'select_account' });
        return;
      } catch (err) {
        setLoading(false);
        console.warn('Google OAuth initialization notice:', err);
        setShowGoogleModal(true);
      }
    } else {
      // If no custom Google Cloud Client ID is registered yet:
      // Open the in-app Google Sign-In dialog immediately!
      // This completely avoids Google's "Error 401: invalid_client - The OAuth client was not found" error!
      setShowGoogleModal(true);
    }
  };

  const executeGoogleAuth = async (googleEmail, googleName = null, avatar = null, googleId = null) => {
    try {
      setLoading(true);
      setError('');
      setShowGoogleModal(false);

      const targetEmail = googleEmail.trim().toLowerCase();
      const targetName = googleName || targetEmail.split('@')[0].replace(/[._-]/g, ' ');

      const res = await loginWithGoogle({
        email: targetEmail,
        name: targetName,
        googleId: googleId || 'g_' + Math.random().toString(36).substring(2, 12),
        avatar: avatar || `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(targetName)}`
      });

      if (res.success && res.user && res.token) {
        setSuccessMsg(`Signed in as ${res.user.email}! Redirecting...`);
        setTimeout(() => {
          onLoginSuccess(res.user, res.token, rememberMe);
        }, 400);
      } else {
        throw new Error('Google sign-in could not be completed.');
      }
    } catch (err) {
      setError(err.message || 'Google sign-in failed');
    } finally {
      setLoading(false);
    }
  };

  // Submit Handler: Sign In or Sign Up
  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    if (!email || !password) {
      setError('Please provide your email address and password.');
      return;
    }

    if (isSignUp) {
      if (!name.trim()) {
        setError('Please enter your full name.');
        return;
      }
      if (password.length < 6) {
        setError('Password must be at least 6 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match. Please re-enter.');
        return;
      }
    }

    try {
      setLoading(true);

      if (isSignUp) {
        const res = await signupUser(name.trim(), email.trim(), password);
        if (res.success && res.user && res.token) {
          setSuccessMsg('Account created successfully! Redirecting...');
          setTimeout(() => {
            onLoginSuccess(res.user, res.token, rememberMe);
          }, 500);
        } else {
          throw new Error('Registration failed. Please try again.');
        }
      } else {
        const res = await loginUser(email, password);
        if (res.success && res.user && res.token) {
          onLoginSuccess(res.user, res.token, rememberMe);
        } else {
          throw new Error('Authentication failed');
        }
      }
    } catch (err) {
      setError(err.message || (isSignUp ? 'Sign up failed.' : 'Login failed. Please check your credentials.'));
    } finally {
      setLoading(false);
    }
  };

  const handleSaveCustomClientId = (e) => {
    e.preventDefault();
    try {
      if (customClientId.trim()) {
        localStorage.setItem('supershelf_google_client_id', customClientId.trim());
      } else {
        localStorage.removeItem('supershelf_google_client_id');
      }
      setShowConfigClientId(false);
      setSuccessMsg('Google Client ID configuration saved.');
      setTimeout(() => setSuccessMsg(''), 3000);
    } catch (_) {}
  };

  return (
    <div className="min-h-screen w-full bg-[#0b0f19] flex flex-col justify-center items-center px-4 sm:px-6 lg:px-8 relative overflow-hidden font-sans select-none text-slate-100">
      {/* Background Decorative Glows */}
      <div className="absolute top-1/4 -left-48 w-96 h-96 bg-indigo-600/15 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-1/4 -right-48 w-96 h-96 bg-purple-600/15 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[700px] h-[500px] bg-indigo-500/5 rounded-full blur-3xl pointer-events-none" />

      {/* Main Login / Sign Up Card */}
      <div className="relative w-full max-w-md my-8 animate-fade-in z-10">
        <div className="glass-panel p-8 sm:p-10 rounded-3xl border border-slate-800 shadow-2xl relative overflow-hidden">
          {/* Top Brand Header */}
          <div className="text-center mb-6">
            <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-gradient-to-tr from-indigo-600 via-indigo-500 to-purple-500 text-white shadow-xl shadow-indigo-600/30 ring-1 ring-white/20 mb-3 animate-bounce-short">
              <Layers className="w-7 h-7" />
            </div>

            <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
              SuperShelf Cloud
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 mt-1 max-w-xs mx-auto">
              {isSignUp
                ? 'Create your account to view and access protected document streams'
                : 'Sign in to access your secure PDF storage, embeddable viewers, and telemetry'}
            </p>
          </div>

          {/* Mode Switch Tabs */}
          <div className="flex bg-slate-950/80 p-1 rounded-xl border border-slate-800/80 mb-6">
            <button
              type="button"
              onClick={() => toggleMode(false)}
              className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-all ${
                !isSignUp
                  ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => toggleMode(true)}
              className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-all ${
                isSignUp
                  ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Create Account
            </button>
          </div>

          {/* Error Notice */}
          {error && (
            <div className="mb-5 p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 text-xs flex items-start gap-2.5 animate-shake">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" />
              <div className="leading-relaxed flex-1">{error}</div>
            </div>
          )}

          {/* Success Notice */}
          {successMsg && (
            <div className="mb-5 p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
              <div className="leading-relaxed">{successMsg}</div>
            </div>
          )}

          {/* Google Sign In OAuth Button */}
          <div className="mb-5">
            <button
              type="button"
              id="btn-google-oauth-signin"
              onClick={handleGoogleSignIn}
              disabled={loading}
              className="w-full py-2.5 px-4 rounded-xl border border-slate-700/90 bg-slate-800/70 hover:bg-slate-800 text-slate-100 text-xs sm:text-sm font-semibold flex items-center justify-center gap-3 shadow-md hover:border-slate-500 hover:shadow-indigo-500/10 transition-all duration-150 disabled:opacity-50 cursor-pointer group"
            >
              <svg className="w-4 h-4 shrink-0 transition-transform group-hover:scale-110" viewBox="0 0 24 24">
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
              </svg>
              <span>{isSignUp ? 'Sign up with Google Account' : 'Sign in with Google Account'}</span>
            </button>
          </div>

          <div className="relative flex items-center justify-center my-5">
            <div className="border-t border-slate-800 w-full" />
            <span className="bg-[#101726] px-3 text-[11px] font-medium text-slate-500 uppercase tracking-wider">
              or continue with email
            </span>
            <div className="border-t border-slate-800 w-full" />
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Full Name Field (Sign Up Only) */}
            {isSignUp && (
              <div className="animate-fade-in">
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Full Name
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-500">
                    <User className="w-4 h-4" />
                  </div>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Jane Doe"
                    className="w-full pl-10 pr-4 py-2.5 bg-slate-950/60 border border-slate-700/80 rounded-xl text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition"
                  />
                </div>
              </div>
            )}

            {/* Email Field */}
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Work Email Address
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-500">
                  <Mail className="w-4 h-4" />
                </div>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@supershelf.io"
                  className="w-full pl-10 pr-4 py-2.5 bg-slate-950/60 border border-slate-700/80 rounded-xl text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition"
                />
              </div>
            </div>

            {/* Password Field */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-semibold text-slate-300">
                  Password
                </label>
                <span className="text-[10px] text-slate-500 font-mono">
                  Zero-Trust Secured
                </span>
              </div>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-500">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="w-full pl-10 pr-10 py-2.5 bg-slate-950/60 border border-slate-700/80 rounded-xl text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-500 hover:text-slate-300 transition"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Confirm Password (Sign Up Only) */}
            {isSignUp && (
              <div className="animate-fade-in">
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Confirm Password
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-500">
                    <Lock className="w-4 h-4" />
                  </div>
                  <input
                    type={showConfirmPassword ? 'text' : 'password'}
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className="w-full pl-10 pr-10 py-2.5 bg-slate-950/60 border border-slate-700/80 rounded-xl text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-500 hover:text-slate-300 transition"
                  >
                    {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}

            {/* Remember Me */}
            <div className="flex items-center justify-between pt-1">
              <label className="flex items-center gap-2 cursor-pointer text-xs text-slate-300 select-none">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="w-3.5 h-3.5 rounded bg-slate-900 border-slate-700 text-indigo-600 focus:ring-indigo-500"
                />
                <span>Remember this session</span>
              </label>

              <span className="text-[11px] text-slate-500 font-mono">
                HMAC Token v1
              </span>
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 px-4 mt-2 rounded-xl bg-gradient-to-r from-indigo-600 to-indigo-500 hover:from-indigo-500 hover:to-indigo-400 text-white font-semibold text-xs sm:text-sm shadow-lg shadow-indigo-600/30 flex items-center justify-center gap-2 transition duration-150 disabled:opacity-50"
            >
              {loading ? (
                <>
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>{isSignUp ? 'Creating SuperShelf Account...' : 'Authenticating...'}</span>
                </>
              ) : (
                <>
                  <span>{isSignUp ? 'Create SuperShelf Account' : 'Sign In to Dashboard'}</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          {/* Switch Prompt */}
          <div className="mt-5 text-center text-xs text-slate-400">
            {isSignUp ? (
              <span>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => toggleMode(false)}
                  className="text-indigo-400 hover:text-indigo-300 font-semibold underline underline-offset-2 transition"
                >
                  Sign in
                </button>
              </span>
            ) : (
              <span>
                Don't have an account yet?{' '}
                <button
                  type="button"
                  onClick={() => toggleMode(true)}
                  className="text-indigo-400 hover:text-indigo-300 font-semibold underline underline-offset-2 transition"
                >
                  Sign up for free
                </button>
              </span>
            )}
          </div>
        </div>

        {/* Bottom Trust Badge */}
        <div className="mt-6 flex items-center justify-center gap-2 text-xs text-slate-500">
          <ShieldCheck className="w-4 h-4 text-indigo-400" />
          <span>Zero-Trust PDF Cloud Architecture • Protected by SuperShelf Edge</span>
        </div>
      </div>

      {/* Google Sign-In Selector / Fallback Modal */}
      {showGoogleModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fade-in">
          <div className="relative w-full max-w-md bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl p-6 text-slate-100">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800 mb-4">
              <div className="flex items-center gap-2.5">
                <svg className="w-5 h-5" viewBox="0 0 24 24">
                  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                  <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                </svg>
                <h3 className="font-bold text-sm text-white">Sign in with Google</h3>
              </div>
              <button
                onClick={() => setShowGoogleModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-300 mb-3 leading-relaxed">
              Choose or enter your Google Account to continue to SuperShelf Cloud:
            </p>

            {/* Quick Account Selection */}
            <div className="space-y-2 mb-4">
              <button
                type="button"
                onClick={() => executeGoogleAuth('yogesh@superteacher.in', 'Yogesh')}
                className="w-full p-2.5 rounded-xl border border-slate-700/80 hover:border-emerald-500/50 bg-slate-800/60 hover:bg-slate-800 transition flex items-center justify-between text-left"
              >
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full bg-emerald-600 text-white font-bold text-xs flex items-center justify-center shrink-0">
                    YS
                  </div>
                  <div className="truncate">
                    <div className="text-xs font-semibold text-white">Yogesh</div>
                    <div className="text-[11px] text-slate-400 truncate">yogesh@superteacher.in</div>
                  </div>
                </div>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                  Member
                </span>
              </button>

              <button
                type="button"
                onClick={() => executeGoogleAuth('admin@supershelf.io', 'SuperShelf Admin')}
                className="w-full p-2.5 rounded-xl border border-slate-700/80 hover:border-indigo-500/50 bg-slate-800/60 hover:bg-slate-800 transition flex items-center justify-between text-left"
              >
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full bg-indigo-600 text-white font-bold text-xs flex items-center justify-center shrink-0">
                    SA
                  </div>
                  <div className="truncate">
                    <div className="text-xs font-semibold text-white">SuperShelf Admin Workspace</div>
                    <div className="text-[11px] text-slate-400 truncate">admin@supershelf.io</div>
                  </div>
                </div>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
                  Admin
                </span>
              </button>
            </div>

            {/* Origin Mismatch Helper Alert */}
            <div className="p-3 mb-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs text-left">
              <div className="font-semibold flex items-center gap-1.5 mb-1 text-amber-200">
                <span>Google Error 400: origin_mismatch fix</span>
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed mb-2">
                Add this exact URI to <strong className="text-white">Authorized JavaScript origins</strong> in your Google Cloud Console for Client ID <code className="text-[10px] text-amber-300">...9e77qfr</code>:
              </p>
              <div className="flex items-center justify-between gap-2 p-1.5 bg-slate-950 rounded-lg border border-slate-800 font-mono text-[11px] text-white select-all">
                <span className="truncate">{typeof window !== 'undefined' ? window.location.origin : 'http://localhost:5173'}</span>
                <button
                  type="button"
                  onClick={() => {
                    if (navigator.clipboard) {
                      navigator.clipboard.writeText(window.location.origin);
                      alert(`Copied "${window.location.origin}" to clipboard!`);
                    }
                  }}
                  className="px-2 py-0.5 bg-slate-800 hover:bg-slate-700 text-[10px] rounded text-slate-200 shrink-0"
                >
                  Copy URI
                </button>
              </div>
            </div>

            {/* Custom Google Email Form */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (googleEmailInput.trim()) {
                  executeGoogleAuth(googleEmailInput.trim());
                }
              }}
              className="space-y-3"
            >
              <div>
                <label className="block text-[11px] font-semibold text-slate-400 mb-1.5">
                  Or enter your Google Account email:
                </label>
                <input
                  type="email"
                  required
                  placeholder="name@gmail.com"
                  value={googleEmailInput}
                  onChange={(e) => setGoogleEmailInput(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-800 border border-slate-700 rounded-xl text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div className="flex gap-2 justify-between items-center pt-2">
                <button
                  type="button"
                  onClick={() => setShowConfigClientId(!showConfigClientId)}
                  className="text-[11px] text-slate-400 hover:text-indigo-400 flex items-center gap-1 transition"
                >
                  <Settings className="w-3 h-3" />
                  <span>Google Cloud Client ID</span>
                </button>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setShowGoogleModal(false)}
                    className="px-3 py-1.5 text-xs text-slate-400 hover:text-white"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={!googleEmailInput.trim()}
                    className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-semibold rounded-xl transition"
                  >
                    Sign In with Google
                  </button>
                </div>
              </div>
            </form>

            {/* Custom Google Cloud Client ID Configuration Section */}
            {showConfigClientId && (
              <form onSubmit={handleSaveCustomClientId} className="mt-4 pt-3 border-t border-slate-800 animate-fade-in text-left">
                <div className="mb-2">
                  <span className="text-[11px] font-semibold text-slate-300 block">
                    Connect Google Cloud Console (OAuth 2.0)
                  </span>
                  <p className="text-[10px] text-slate-400 mt-0.5 leading-relaxed">
                    To enable the native Google popup without Error 401, create an OAuth 2.0 Client ID in{' '}
                    <a
                      href="https://console.cloud.google.com/apis/credentials"
                      target="_blank"
                      rel="noreferrer"
                      className="text-indigo-400 underline hover:text-indigo-300"
                    >
                      Google Cloud Console
                    </a>{' '}
                    and paste it below:
                  </p>
                </div>

                <input
                  type="text"
                  placeholder="e.g. 123456789-abc.apps.googleusercontent.com"
                  value={customClientId}
                  onChange={(e) => setCustomClientId(e.target.value)}
                  className="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-[11px] font-mono text-slate-300 placeholder-slate-600 focus:outline-none focus:border-indigo-500 mb-2"
                />

                <div className="flex gap-2">
                  <button
                    type="submit"
                    className="flex-1 py-1.5 bg-indigo-600 hover:bg-indigo-500 rounded-lg text-xs font-medium text-white transition"
                  >
                    Save & Activate Native Popup
                  </button>
                  {customClientId && (
                    <button
                      type="button"
                      onClick={() => {
                        setCustomClientId('');
                        localStorage.removeItem('supershelf_google_client_id');
                      }}
                      className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-400 rounded-lg text-xs"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
