import express from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { sessions, authService, apiKeyService, googleAuthVerifier } from '../services/container.js';
import { AuthService } from '../services/authService.js';
import { validateBody } from '../http/validate.js';
import { authLimiter } from '../http/rateLimits.js';

const router = express.Router();

export const SESSION_COOKIE = 'ss_session';

function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    const key = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    if (key && !(key in out)) {
      try { out[key] = decodeURIComponent(value); } catch { out[key] = value; }
    }
  }
  return out;
}

function bearerToken(req) {
  const header = req.headers.authorization;
  if (!header || !/^Bearer\s+/i.test(header)) return null;
  return header.replace(/^Bearer\s+/i, '').trim() || null;
}

/** The session token from the cookie (browsers) or Authorization header (scripts/CLI). */
export function sessionTokenFrom(req) {
  const fromCookie = parseCookies(req.headers.cookie)[SESSION_COOKIE];
  if (fromCookie) return fromCookie;
  const bearer = bearerToken(req);
  return bearer && bearer.startsWith('sss_') ? bearer : null;
}

/** The API key from X-API-Key or an `ss_live_` Bearer token. */
export function apiKeyFrom(req) {
  const header = req.headers['x-api-key'];
  if (typeof header === 'string' && header) return header;
  const bearer = bearerToken(req);
  return bearer && bearer.startsWith('ss_live_') ? bearer : null;
}

/**
 * Resolves who is calling, without rejecting. Sets req.user (session) or req.apiKey.
 * Returns 'session', 'apiKey' or null.
 */
export function resolveCaller(req) {
  if (req._callerResolved !== undefined) return req._callerResolved;
  let kind = null;
  const token = sessionTokenFrom(req);
  const verified = token ? sessions.verify(token) : null;
  if (verified) {
    req.user = AuthService.sanitizeUser(verified.user);
    kind = 'session';
  } else {
    const key = apiKeyFrom(req);
    if (key && apiKeyService.validateKey(key)) {
      req.apiKey = { key: key.slice(0, 12) + '…' };
      kind = 'apiKey';
    }
  }
  req._callerResolved = kind;
  return kind;
}

export function requireAuth(req, res, next) {
  if (resolveCaller(req) !== 'session') {
    return res.status(401).json({ success: false, error: 'Authentication required. Please sign in.' });
  }
  next();
}

export function requireAdmin(req, res, next) {
  requireAuth(req, res, () => {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ success: false, error: 'Administrator privileges required.' });
    }
    next();
  });
}

/** A signed-in user or a server-to-server API key (e.g. the LMS). */
export function requireAuthOrApiKey(req, res, next) {
  if (!resolveCaller(req)) {
    return res.status(401).json({
      success: false,
      error: 'Authentication required. Sign in, or send a valid X-API-Key header.'
    });
  }
  next();
}

function setSessionCookie(res, { token, expiresInSeconds, persistent }) {
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: 'strict',
    path: '/api',
    ...(persistent ? { maxAge: expiresInSeconds * 1000 } : {})
  });
}

function clearSessionCookie(res) {
  res.clearCookie(SESSION_COOKIE, {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: 'strict',
    path: '/api'
  });
}

const loginSchema = z.object({
  email: z.string().trim().min(3).max(254),
  password: z.string().min(1).max(512),
  rememberMe: z.boolean().optional()
});

const googleSchema = z.object({
  credential: z.string().min(10).max(8192),
  rememberMe: z.boolean().optional()
});

// POST /api/v1/auth/signup — public registration is disabled.
router.post('/signup', (req, res) => {
  res.status(403).json({
    success: false,
    error: 'Public registration is disabled. Please contact your administrator for account access.'
  });
});

// GET /api/v1/auth/config — what sign-in options the server offers.
router.get('/config', (req, res) => {
  res.json({ success: true, googleClientId: googleAuthVerifier.enabled ? config.googleClientId : null });
});

// POST /api/v1/auth/google
router.post('/google', authLimiter, validateBody(googleSchema), async (req, res) => {
  try {
    const result = await authService.loginWithGoogle({
      credential: req.body.credential,
      remember: req.body.rememberMe !== false
    });
    setSessionCookie(res, result);
    res.json({ success: true, user: result.user });
  } catch (err) {
    res.status(401).json({ success: false, error: err.message || 'Google authentication failed' });
  }
});

// POST /api/v1/auth/login
router.post('/login', authLimiter, validateBody(loginSchema), async (req, res) => {
  try {
    const result = await authService.loginWithPassword(req.body.email, req.body.password, {
      remember: req.body.rememberMe !== false
    });
    setSessionCookie(res, result);
    res.json({ success: true, user: result.user });
  } catch (err) {
    res.status(401).json({ success: false, error: err.message || 'Invalid email or password.' });
  }
});

// GET /api/v1/auth/me
router.get('/me', requireAuth, (req, res) => {
  res.json({ success: true, user: req.user });
});

// POST /api/v1/auth/logout — revokes the session server-side.
router.post('/logout', (req, res) => {
  const token = sessionTokenFrom(req);
  if (token) authService.logout(token);
  clearSessionCookie(res);
  res.json({ success: true, message: 'Logged out successfully' });
});

export default router;
