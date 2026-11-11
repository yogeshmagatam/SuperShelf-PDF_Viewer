import express from 'express';
import { z } from 'zod';
import { requireAuth, requireAdmin } from './auth.js';
import { validateBody } from '../http/validate.js';
import * as orgs from '../repos/orgs.js';
import * as users from '../repos/users.js';
import { sessions } from '../services/container.js';
import { PasswordHasher } from '../services/passwordHasher.js';
import { Email } from '../domain/email.js';
import { audit } from '../services/audit.js';

const router = express.Router();

// GET /api/v1/org — the caller's current organization
router.get('/', requireAuth, async (req, res, next) => {
  try {
    const org = await orgs.getOrg(req.orgId);
    res.json({ success: true, organization: { id: org.id, name: org.name }, role: req.user.role });
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/org/members — people with access to this organization (admin only)
router.get('/members', requireAdmin, async (req, res, next) => {
  try {
    res.json({ success: true, members: await orgs.listMembers(req.orgId) });
  } catch (err) {
    next(err);
  }
});

const memberSchema = z.object({
  email: z.string().trim().max(254),
  name: z.string().trim().max(120).optional(),
  role: z.enum(['admin', 'member']).default('member'),
  // Optional initial password; without one the person signs in with Google.
  password: z.string().min(12).max(512).optional()
});

// POST /api/v1/org/members — grant someone access (admin only)
router.post('/members', requireAdmin, validateBody(memberSchema), async (req, res, next) => {
  try {
    let email;
    try {
      email = new Email(req.body.email).value;
    } catch {
      return res.status(400).json({ success: false, error: 'Please enter a valid email address' });
    }

    let user = await users.getUserByEmail(email);
    if (!user) {
      user = await users.createUser({
        email,
        name: req.body.name || email.split('@')[0],
        passwordHash: req.body.password ? await PasswordHasher.hash(req.body.password) : null,
        provider: req.body.password ? 'password' : 'google'
      });
    }
    await orgs.setMembership(req.orgId, user.id, req.body.role);
    await audit(req, 'member.add', {
      targetType: 'user',
      targetId: user.id,
      meta: { email: user.email, role: req.body.role }
    });
    res
      .status(201)
      .json({ success: true, member: { id: user.id, email: user.email, name: user.name, role: req.body.role } });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/v1/org/members/:userId — change a member's role (admin only; keeps at least one admin)
router.patch(
  '/members/:userId',
  requireAdmin,
  validateBody(z.object({ role: z.enum(['admin', 'member']) })),
  async (req, res, next) => {
    try {
      const target = await orgs.getMembership(req.orgId, req.params.userId);
      if (!target) return res.status(404).json({ success: false, error: 'Member not found' });
      if (target.role === 'admin' && req.body.role === 'member') {
        const admins = (await orgs.listMembers(req.orgId)).filter(m => m.role === 'admin');
        if (admins.length <= 1) {
          return res
            .status(400)
            .json({ success: false, error: 'An organization must keep at least one administrator' });
        }
      }
      await orgs.setMembership(req.orgId, req.params.userId, req.body.role);
      await audit(req, 'member.role_change', {
        targetType: 'user',
        targetId: req.params.userId,
        meta: { role: req.body.role }
      });
      res.json({ success: true });
    } catch (err) {
      next(err);
    }
  }
);

// DELETE /api/v1/org/members/:userId — remove access (admin only, not yourself)
router.delete('/members/:userId', requireAdmin, async (req, res, next) => {
  try {
    if (req.params.userId === req.user.id) {
      return res.status(400).json({ success: false, error: 'You cannot remove yourself' });
    }
    const removed = await orgs.removeMembership(req.orgId, req.params.userId);
    if (!removed) return res.status(404).json({ success: false, error: 'Member not found' });
    await sessions.revokeAllForUser(req.params.userId);
    await audit(req, 'member.remove', { targetType: 'user', targetId: req.params.userId });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

export default router;
