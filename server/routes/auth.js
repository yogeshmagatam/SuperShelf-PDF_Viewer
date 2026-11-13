import express from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { sessions, authService, googleAuthVerifier } from '../services/container.js';
import { findApiKey } from '../repos/apiKeys.js';
import { record as recordKeyRequest } from '../repos/apiKeyUsage.js';
import { logger } from '../http/logger.js';
import { audit } from '../services/audit.js';
import { validateBody } from '../http/validate.js';
import { authLimiter, signupLimiter } from '../http/rateLimits.js';
import * as usersRepo from '../repos/users.js';
import * as orgsRepo from '../repos/orgs.js';
import { PasswordHasher } from '../services/passwordHasher.js';
import { Email } from '../domain/email.js';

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
        // Access audit: remember who used the key, from where, and whether it was allowed. Written
        // after the response so it never slows the caller, and a failed write never fails the request.
        res.on('finish', () => {
          recordKeyRequest({
            keyId: found.id,
            orgId: found.orgId,
            method: req.method,
            path: String(req.originalUrl || req.url)
              .split('?')[0]
              .slice(0, 300),
            status: res.statusCode,
            ip: req.ip,
            userAgent: String(req.headers['user-agent'] || '').slice(0, 300)
          }).catch(err => logger.warn({ err }, 'could not record API key request'));
        });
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

const signupSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().min(3).max(254),
  password: z.string().min(12, 'Use at least 12 characters.').max(512),
  organizationName: z.string().trim().min(2).max(120),
  // Accepting the Terms of Service, Privacy Policy and Data Processing Addendum is recorded with a version.
  acceptTerms: z.literal(true, { error: 'You must accept the Terms of Service and the Data Processing Addendum.' })
});

// POST /api/v1/auth/signup — create an organization and its first admin (when self-signup is enabled).
const signupEnabled = (req, res, next) => {
  if (config.selfSignup) return next();
  res.status(403).json({
    success: false,
    error: 'Public registration is disabled. Please contact your administrator for account access.'
  });
};

router.post('/signup', signupLimiter, signupEnabled, validateBody(signupSchema), async (req, res) => {
  try {
    let email;
    try {
      email = new Email(req.body.email).value;
    } catch {
      return res.status(400).json({ success: false, error: 'Please enter a valid email address' });
    }
    if (await usersRepo.getUserByEmail(email)) {
      return res
        .status(409)
        .json({ success: false, error: 'An account with this email already exists. Sign in instead.' });
    }

    const user = await usersRepo.createUser({
      email,
      name: req.body.name,
      passwordHash: await PasswordHasher.hash(req.body.password),
      provider: 'password'
    });
    const org = await orgsRepo.createOrg(req.body.organizationName, undefined, {
      termsVersion: config.legal.version,
      termsAcceptedAt: new Date()
    });
    await orgsRepo.setMembership(org.id, user.id, 'admin');

    const result = await authService.loginWithPassword(email, req.body.password, { remember: true });
    setSessionCookie(res, result);
    await audit(req, 'org.signup', {
      actor: result.user,
      orgId: org.id,
      targetType: 'organization',
      targetId: org.id,
      meta: { termsVersion: config.legal.version }
    });
    res.status(201).json({ success: true, user: result.user });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Could not create the account. Please try again.' });
  }
});

// GET /api/v1/auth/config — what sign-in options the server offers.
router.get('/config', (req, res) => {
  res.json({
    success: true,
    googleClientId: googleAuthVerifier.enabled ? config.googleClientId : null,
    selfSignup: config.selfSignup,
    legalVersion: config.legal.version
  });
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
