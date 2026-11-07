import express from 'express';
import { db } from '../services/db.js';
import { Email } from '../domain/email.js';
import { AuthTokenManager } from '../services/authTokenManager.js';
import { GoogleAuthVerifier } from '../services/googleAuthVerifier.js';
import { AuthService } from '../services/authService.js';

const router = express.Router();

export const SUPER_ADMIN_EMAIL = Email.SUPER_ADMIN_EMAIL;

export function resolveUserRole(email) {
  try {
    return new Email(email).resolveRole();
  } catch {
    return 'user';
  }
}

function getSecretKey() {
  const settings = db.getSettings();
  return process.env.SUPERSHELF_SECRET_KEY || settings?.secretKey || 'supershelf_hmac_master_secret_key_prod_v1';
}

const tokenManager = new AuthTokenManager(getSecretKey());
const googleAuthVerifier = new GoogleAuthVerifier();
const authService = new AuthService({ db, tokenManager, googleAuthVerifier });

export function createAuthToken(user) {
  return tokenManager.createToken(user);
}

export function verifyAuthToken(token) {
  return tokenManager.verifyToken(token);
}

// RBAC Middleware: Requires valid authentication
export function requireAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    const token = authHeader?.replace(/^Bearer\s+/i, '');

    if (!token) {
      return res.status(401).json({ success: false, error: 'Authentication required. Please sign in.' });
    }

    const payload = verifyAuthToken(token);
    if (!payload) {
      return res.status(401).json({ success: false, error: 'Session expired or invalid. Please sign in again.' });
    }

    req.user = payload;
    next();
  } catch {
    return res.status(500).json({ success: false, error: 'Authentication verification failure' });
  }
}

// RBAC Middleware: Requires Admin role (only admin@supershelf.io)
export function requireAdmin(req, res, next) {
  requireAuth(req, res, () => {
    if (req.user?.role !== 'admin') {
      return res.status(403).json({
        success: false,
        error: 'Administrator privileges required. This action is restricted to the SuperShelf administrator.'
      });
    }
    next();
  });
}

// POST /api/v1/auth/signup (Disabled: SuperShelf uses enterprise authentication)
router.post('/signup', (req, res) => {
  return res.status(403).json({
    success: false,
    error: 'Public registration is disabled. Please contact your administrator for account access.'
  });
});

// POST /api/v1/auth/google
router.post('/google', async (req, res) => {
  try {
    const { credential } = req.body;
    if (!credential) {
      return res.status(400).json({
        success: false,
        error: 'Google ID token credential is required for sign-in.'
      });
    }

    const result = await authService.loginWithGoogle({ credential });
    return res.json(result);
  } catch (err) {
    console.error('Google auth error:', err.message);
    return res.status(401).json({
      success: false,
      error: err.message || 'Google authentication failed'
    });
  }
});

// POST /api/v1/auth/login
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({
        success: false,
        error: 'Please enter both email and password.'
      });
    }

    const result = await authService.loginWithPassword(email, password);
    return res.json(result);
  } catch (err) {
    return res.status(401).json({
      success: false,
      error: err.message || 'Invalid email or password.'
    });
  }
});

// GET /api/v1/auth/me
router.get('/me', (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    const token = authHeader?.replace(/^Bearer\s+/i, '');

    if (!token) {
      return res.status(401).json({ success: false, error: 'No authorization token provided' });
    }

    const payload = verifyAuthToken(token);
    if (!payload) {
      return res.status(401).json({ success: false, error: 'Session token invalid or expired' });
    }

    const user = db.getUserByEmail(payload.email);
    if (!user) {
      return res.status(404).json({ success: false, error: 'User profile not found' });
    }

    return res.json({
      success: true,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: resolveUserRole(user.email),
        avatar: user.avatar || null
      }
    });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/v1/auth/logout
router.post('/logout', (req, res) => {
  return res.json({ success: true, message: 'Logged out successfully' });
});

export default router;
