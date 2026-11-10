import rateLimit from 'express-rate-limit';
import { config } from '../config.js';

function limiter({ windowMs, limit, message }) {
  if (config.disableRateLimits) {
    return (req, res, next) => next();
  }
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { success: false, error: message }
  });
}

/** Login attempts: 10 per 15 minutes per IP. */
export const authLimiter = limiter({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  message: 'Too many sign-in attempts. Please wait 15 minutes and try again.'
});

/** Lead submissions: 20 per 10 minutes per IP. */
export const leadLimiter = limiter({
  windowMs: 10 * 60 * 1000,
  limit: 20,
  message: 'Too many submissions. Please try again later.'
});

/** Viewer telemetry: 300 events per minute per IP. */
export const analyticsLimiter = limiter({
  windowMs: 60 * 1000,
  limit: 300,
  message: 'Too many analytics events.'
});

/** AI chat: 30 questions per minute per IP. */
export const chatLimiter = limiter({
  windowMs: 60 * 1000,
  limit: 30,
  message: 'Too many questions. Please slow down.'
});

/** Everything under /api: 1000 requests per minute per IP. */
export const apiLimiter = limiter({
  windowMs: 60 * 1000,
  limit: 1000,
  message: 'Too many requests.'
});
