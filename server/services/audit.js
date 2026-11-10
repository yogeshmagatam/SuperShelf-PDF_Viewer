import { insertAudit } from '../repos/audit.js';
import { logger } from '../http/logger.js';

/**
 * Records who did what in the caller's organization. Never throws: an audit write failing
 * must not fail the action itself, but it is logged loudly.
 *
 * @param {import('express').Request} req
 * @param {string} action e.g. 'document.delete'
 * @param {{ targetType?: string, targetId?: string, meta?: object, orgId?: string, actor?: object }} [details]
 */
export async function audit(req, action, { targetType, targetId, meta = {}, orgId, actor } = {}) {
  try {
    const user = actor || req.user;
    await insertAudit({
      orgId: orgId || req.orgId,
      actorId: user?.id || null,
      actorLabel: user ? (user.email || user.id) : (req.apiKey ? `api-key:${req.apiKey.name}` : 'system'),
      action,
      targetType: targetType || null,
      targetId: targetId || null,
      meta,
      ip: req.ip || null
    });
  } catch (err) {
    logger.error({ err, action }, 'failed to write audit log entry');
  }
}
