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
import { exportLimiter } from '../http/rateLimits.js';
import { streamOrgExport } from '../services/orgExport.js';
import { requestDeletion, cancelDeletion } from '../services/orgDeletion.js';
import { assertWithinPlan } from '../billing/limits.js';
import { logger } from '../http/logger.js';

const router = express.Router();

// GET /api/v1/org — the caller's current organization
router.get('/', requireAuth, async (req, res, next) => {
  try {
    const org = await orgs.getOrg(req.orgId);
    res.json({
      success: true,
      organization: {
        id: org.id,
        name: org.name,
        plan: org.plan,
        deletionScheduledFor: org.deletionScheduledFor
      },
      role: req.user.role
    });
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
  // Initial password. Required when the person has no SuperShelf account yet.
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
      if (!req.body.password) {
        return res
          .status(400)
          .json({ success: false, error: 'Set an initial password so this person can sign in' });
      }
      user = await users.createUser({
        email,
        name: req.body.name || email.split('@')[0],
        passwordHash: await PasswordHasher.hash(req.body.password),
        provider: 'password'
      });
    }
    // Adding a new person counts against the plan; changing the role of an existing member does not.
    if (!(await orgs.getMembership(req.orgId, user.id))) await assertWithinPlan(req.orgId, { members: 1 });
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

// PUT /api/v1/org/members/:userId/password — set a member's password (admin only, not yourself).
// Signs the person out everywhere. Refused when they also belong to another organization, so an admin
// here cannot take over an account that has access somewhere else.
router.put(
  '/members/:userId/password',
  requireAdmin,
  validateBody(z.object({ password: z.string().min(12).max(512) })),
  async (req, res, next) => {
    try {
      if (req.params.userId === req.user.id) {
        return res.status(400).json({ success: false, error: 'You cannot set your own password here' });
      }
      if (!(await orgs.getMembership(req.orgId, req.params.userId))) {
        return res.status(404).json({ success: false, error: 'Member not found' });
      }
      const memberOf = await orgs.listMembershipsForUser(req.params.userId);
      if (memberOf.some(m => m.orgId !== req.orgId)) {
        return res.status(409).json({
          success: false,
          error: 'This person also belongs to another organization, so only they can change their password'
        });
      }
      await users.updateUser(req.params.userId, { passwordHash: await PasswordHasher.hash(req.body.password) });
      await sessions.revokeAllForUser(req.params.userId);
      await audit(req, 'member.password_set', { targetType: 'user', targetId: req.params.userId });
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

// GET /api/v1/org/export — download everything the organization has stored, as a ZIP (admin only).
// Data portability and access: GDPR Art. 15 and 20, DPDP Act s. 11.
router.get('/export', requireAdmin, exportLimiter, async (req, res, next) => {
  try {
    const counts = await streamOrgExport(req.orgId, res, { log: req.log || logger });
    await audit(req, 'org.export', { targetType: 'organization', targetId: req.orgId, meta: counts });
  } catch (err) {
    if (res.headersSent) {
      (req.log || logger).error({ err }, 'export failed part-way');
      return res.destroy(err);
    }
    next(err);
  }
});

const deletionSchema = z.object({
  /** Must equal the organization's name, so a stray click cannot erase everything. */
  confirm: z.string().min(1).max(200),
  /** Skip the grace period and erase right away. */
  immediate: z.boolean().default(false)
});

// POST /api/v1/org/deletion — erase the whole organization after a grace period (admin only).
// Erasure: GDPR Art. 17, DPDP Act s. 12.
router.post('/deletion', requireAdmin, validateBody(deletionSchema), async (req, res, next) => {
  try {
    const org = await orgs.getOrg(req.orgId);
    if (req.body.confirm !== org.name) {
      return res
        .status(400)
        .json({ success: false, error: 'Type the organization name exactly to confirm the deletion.' });
    }
    const updated = await requestDeletion(req.orgId, { immediate: req.body.immediate });
    await audit(req, 'org.deletion_requested', {
      targetType: 'organization',
      targetId: req.orgId,
      meta: { immediate: req.body.immediate, scheduledFor: updated.deletionScheduledFor }
    });
    res.status(202).json({
      success: true,
      deletionScheduledFor: updated.deletionScheduledFor,
      message: req.body.immediate
        ? 'Deletion has started. All data will be erased within minutes.'
        : 'Deletion is scheduled. You can cancel until then.'
    });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/v1/org/deletion — cancel a scheduled deletion (admin only)
router.delete('/deletion', requireAdmin, async (req, res, next) => {
  try {
    await cancelDeletion(req.orgId);
    await audit(req, 'org.deletion_cancelled', { targetType: 'organization', targetId: req.orgId });
    res.json({ success: true, message: 'Deletion cancelled.' });
  } catch (err) {
    next(err);
  }
});

export default router;
