import { createClient } from 'redis';
import { config } from '../config.js';
import { logger } from '../http/logger.js';

/**
 * Shared Redis client, or null when REDIS_URL is unset (single instance / development).
 * Used for state that must be shared by every API instance, such as rate-limit counters.
 *
 * connect() is called right away and node-redis reconnects on its own after a drop.
 */
export const redis = config.redisUrl
  ? createClient({
      url: config.redisUrl,
      // Fail fast while disconnected instead of queueing: callers (the rate limiter) treat
      // an error as "let the request through", which is better than hanging every request.
      disableOfflineQueue: true,
      socket: { connectTimeout: 5000 }
    })
  : null;

if (redis) {
  let lastError = 0;
  redis.on('error', err => {
    // A down Redis reports an error on every reconnect attempt; log at most once a minute.
    if (Date.now() - lastError > 60_000) {
      lastError = Date.now();
      logger.error({ err }, 'redis error');
    }
  });
  if (config.nodeEnv !== 'test') {
    redis.connect().catch(err => logger.error({ err }, 'redis connect failed'));
  }
}

export async function redisHealthy() {
  if (!redis) return true;
  if ((await redis.ping()) !== 'PONG') throw new Error('Redis did not answer PING');
  return true;
}

export async function closeRedis() {
  if (redis?.isOpen) await redis.close();
}
