// Shared, configured service instances for the HTTP layer.
import { config } from '../config.js';
import { SessionService } from './sessionService.js';
import { AuthService } from './authService.js';

export const sessions = new SessionService({ ttlSeconds: config.sessionTtlSeconds });
export const authService = new AuthService({ sessions });
