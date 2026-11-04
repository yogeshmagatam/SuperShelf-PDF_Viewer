import express from 'express';
import crypto from 'crypto';
import { db } from '../services/db.js';

const router = express.Router();

export const SUPER_ADMIN_EMAIL = 'admin@supershelf.io';

export function resolveUserRole(email) {
  if (!email || typeof email !== 'string') return 'user';
  return email.trim().toLowerCase() === SUPER_ADMIN_EMAIL.toLowerCase() ? 'admin' : 'user';
}

function getSecret() {
  const settings = db.getSettings();
  return settings.secretKey || 'supershelf_hmac_master_secret_key_prod_v1';
}

export function createAuthToken(user) {
  const effectiveRole = resolveUserRole(user.email);
  const payload = Buffer.from(JSON.stringify({
    userId: user.id,
    email: user.email,
    name: user.name,
    role: effectiveRole,
    exp: Math.floor(Date.now() / 1000) + 7 * 86400 // 7 days valid
  })).toString('base64url');

  const signature = crypto.createHmac('sha256', getSecret()).update(payload).digest('base64url');
  return `${payload}.${signature}`;
}

export function verifyAuthToken(token) {
  if (!token || !token.includes('.')) return null;
  const [payloadB64, signature] = token.split('.');
  const expectedSig = crypto.createHmac('sha256', getSecret()).update(payloadB64).digest('base64url');

  if (signature !== expectedSig) return null;

  try {
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf-8'));
    if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) {
      return null; // Expired
    }
    // Ensure role matches authoritative resolution
    payload.role = resolveUserRole(payload.email);
    return payload;
  } catch (err) {
    return null;
  }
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
  } catch (err) {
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

// POST /api/v1/auth/signup
router.post('/signup', (req, res) => {
  try {
    const { name, email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        error: 'Email and password are required to create an account.'
      });
    }

    if (password.length < 6) {
      return res.status(400).json({
        success: false,
        error: 'Password must be at least 6 characters long.'
      });
    }

    const trimmedEmail = email.trim().toLowerCase();
    const existing = db.getUserByEmail(trimmedEmail);

    if (existing) {
      return res.status(409).json({
        success: false,
        error: 'An account with this email address already exists. Please sign in instead.'
      });
    }

    const cleanName = (name || trimmedEmail.split('@')[0].replace(/[._-]/g, ' ')).trim();
    const capitalizedName = cleanName.charAt(0).toUpperCase() + cleanName.slice(1);
    const assignedRole = resolveUserRole(trimmedEmail);

    const newUser = {
      id: 'usr_' + Math.random().toString(36).substring(2, 10),
      name: capitalizedName || (assignedRole === 'admin' ? 'SuperShelf Admin' : 'Member'),
      email: trimmedEmail,
      passwordHash: password,
      role: assignedRole,
      provider: 'email',
      createdAt: new Date().toISOString()
    };

    db.saveUser(newUser);
    const token = createAuthToken(newUser);

    return res.status(201).json({
      success: true,
      token,
      user: {
        id: newUser.id,
        name: newUser.name,
        email: newUser.email,
        role: newUser.role
      }
    });
  } catch (err) {
    console.error('Signup error:', err);
    return res.status(500).json({ success: false, error: err.message || 'Server signup failed' });
  }
});

// POST /api/v1/auth/google
router.post('/google', (req, res) => {
  try {
    let { credential, email, name, avatar, googleId } = req.body;

    // Handle Google Identity Services (GIS) ID token (JWT)
    if (credential && typeof credential === 'string') {
      try {
        const parts = credential.split('.');
        if (parts.length >= 2) {
          const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf-8'));
          if (payload.email) {
            email = payload.email;
            name = name || payload.name;
            avatar = avatar || payload.picture;
            googleId = googleId || payload.sub;
          }
        }
      } catch (jwtErr) {
        console.warn('Google JWT decoding notice:', jwtErr.message);
      }
    }

    if (!email) {
      return res.status(400).json({
        success: false,
        error: 'Google account email is required.'
      });
    }

    const trimmedEmail = email.trim().toLowerCase();
    const assignedRole = resolveUserRole(trimmedEmail);
    let user = db.getUserByEmail(trimmedEmail);

    if (!user) {
      const cleanName = (name || trimmedEmail.split('@')[0].replace(/[._-]/g, ' ')).trim();
      const capitalizedName = cleanName.charAt(0).toUpperCase() + cleanName.slice(1);
      user = {
        id: 'usr_g_' + (googleId ? String(googleId).slice(0, 10) : Math.random().toString(36).substring(2, 10)),
        name: capitalizedName || (assignedRole === 'admin' ? 'SuperShelf Admin' : 'Google User'),
        email: trimmedEmail,
        avatar: avatar || null,
        role: assignedRole,
        provider: 'google',
        createdAt: new Date().toISOString()
      };
      db.saveUser(user);
    } else {
      user.role = assignedRole;
      if (!user.provider) user.provider = 'google';
      if (avatar && !user.avatar) user.avatar = avatar;
      if (name && !user.name) user.name = name;
      db.saveUser(user);
    }

    const token = createAuthToken(user);

    return res.json({
      success: true,
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        avatar: user.avatar
      }
    });
  } catch (err) {
    console.error('Google auth error:', err);
    return res.status(500).json({ success: false, error: err.message || 'Google authentication failed' });
  }
});

// POST /api/v1/auth/login
router.post('/login', (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        error: 'Please enter both email and password.'
      });
    }

    const trimmedEmail = email.trim().toLowerCase();
    const assignedRole = resolveUserRole(trimmedEmail);
    let user = db.getUserByEmail(trimmedEmail);

    if (!user) {
      // Auto-provision user account for standard credentials
      const name = trimmedEmail.split('@')[0].replace(/[._-]/g, ' ');
      const capitalizedName = name.charAt(0).toUpperCase() + name.slice(1);
      user = {
        id: 'usr_' + Math.random().toString(36).substring(2, 10),
        name: capitalizedName || (assignedRole === 'admin' ? 'SuperShelf Admin' : 'Member'),
        email: trimmedEmail,
        passwordHash: password,
        role: assignedRole,
        createdAt: new Date().toISOString()
      };
      db.saveUser(user);
    } else {
      // Verify role integrity
      user.role = assignedRole;
      db.saveUser(user);

      // Check password if set
      if (user.passwordHash && user.passwordHash !== password) {
        return res.status(401).json({
          success: false,
          error: assignedRole === 'admin' 
            ? 'Invalid password. For the SuperShelf Administrator, use password: supershelf2026'
            : 'Invalid password. Please check your credentials.'
        });
      }
    }

    const token = createAuthToken(user);

    return res.json({
      success: true,
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        avatar: user.avatar || null
      }
    });
  } catch (err) {
    console.error('Login error:', err);
    return res.status(500).json({ success: false, error: err.message || 'Server login failed' });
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

    // Authoritative role check
    user.role = resolveUserRole(user.email);

    return res.json({
      success: true,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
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
