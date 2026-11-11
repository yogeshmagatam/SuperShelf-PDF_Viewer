import express from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { sessions, authService, googleAuthVerifier } from '../services/container.js';
import { findApiKey } from '../repos/apiKeys.js';
import { audit } from '../services/audit.js';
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
      try {
        out[key] = decodeURIComponent(value);
      } catch {
        out[key] = value;
      }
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
 * Identifies the caller once per request (session cookie/Bearer, or API key) and sets
 * req.user / req.apiKey and req.orgId. Never rejects: route guards below decide.
 */
export async function identify(req, res, next) {
  try {
    req.caller = null;
    const token = sessionTokenFrom(req);
    const user = token ? await sessions.verify(token) : null;
    if (user) {
      req.user = user;
      req.orgId = user.orgId;
      req.caller = 'session';
    } else {
      const key = apiKeyFrom(req);
      const found = key ? await findApiKey(key) : null;
      if (found) {
        req.apiKey = found;
        req.orgId = found.orgId;
        req.caller = 'apiKey';
      }
    }
    next();
  } catch (err) {
    next(err);
  }
}

/** 'session', 'apiKey' or null, as determined by identify(). */
export function resolveCaller(req) {
  return req.caller || null;
}

export function requireAuth(req, res, next) {
  if (req.caller !== 'session') {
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

/**
 * A signed-in user, or a server-to-server API key that holds the given scope (e.g. the LMS).
 * Usage: requireAccess('documents:read')
 */
export function requireAccess(scope) {
  return (req, res, next) => {
    if (!req.caller) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required. Sign in, or send a valid X-API-Key header.'
      });
    }
    if (req.caller === 'apiKey' && !(req.apiKey.scopes || []).includes(scope)) {
      return res.status(403).json({
        success: false,
        error: `This API key does not have the "${scope}" scope.`,
        code: 'INSUFFICIENT_SCOPE'
      });
    }
    next();
  };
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
    await audit(req, 'auth.login', { actor: result.user, orgId: result.user.orgId, meta: { method: 'google' } });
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
    await audit(req, 'auth.login', { actor: result.user, orgId: result.user.orgId, meta: { method: 'password' } });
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
router.post('/logout', async (req, res, next) => {
  try {
    const token = sessionTokenFrom(req);
    if (token) await authService.logout(token);
    clearSessionCookie(res);
    res.json({ success: true, message: 'Logged out successfully' });
  } catch (err) {
    next(err);
  }
});

export default router;
