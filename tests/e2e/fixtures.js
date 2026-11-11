/**
 * Throwaway credentials for the end-to-end test server (tests/e2e/server.js).
 * They only ever exist in an in-memory database that is discarded when the run ends.
 */
export const E2E_PORT = Number(process.env.E2E_PORT || 4100);
export const E2E_BASE_URL = `http://localhost:${E2E_PORT}`;
export const E2E_ADMIN_EMAIL = 'e2e-admin@supershelf.test';
export const E2E_ADMIN_PASSWORD = 'e2e-only-password-not-a-secret';
