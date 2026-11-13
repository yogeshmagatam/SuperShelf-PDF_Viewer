const API_BASE = '/api/v1';

// The login session is an httpOnly cookie sent automatically on same-origin requests,
// so no credentials are kept in JavaScript or browser storage.
function getAuthHeaders(extra = {}) {
  return {
    'X-Requested-With': 'SuperShelf',
    'ngrok-skip-browser-warning': 'true',
    ...extra
  };
}

async function safeApiFetch(url, options = {}) {
  const headers = getAuthHeaders(options.headers || {});
  const res = await fetch(url, { credentials: 'same-origin', ...options, headers });
  const text = await res.text();

  let data;
  try {
    data = JSON.parse(text);
  } catch (parseErr) {
    if (text.includes('<!DOCTYPE') || text.includes('<html')) {
      throw new Error(
        `SuperShelf backend is unreachable (${res.status || 'offline'}). Please ensure the backend server is running on port 4000.`
      );
    }
    throw new Error(`Server returned unexpected response (${res.status}): ${text.slice(0, 100)}`);
  }

  return { res, data };
}

export async function fetchDocuments() {
  const { res, data } = await safeApiFetch(`${API_BASE}/documents`);
  if (!res.ok) throw new Error(data.error || 'Failed to fetch documents');
  return data.documents;
}

export async function fetchDocument(id, viewerToken = null) {
  const { res, data } = await safeApiFetch(`${API_BASE}/documents/${id}`, {
    headers: viewerToken ? { 'X-Viewer-Token': viewerToken } : {}
  });
  if (!res.ok) throw new Error(data.error || 'Failed to fetch document');
  return data.document;
}

export async function uploadDocument(formData) {
  // Do not set Content-Type header manually when sending FormData; browser sets boundary
  const headers = getAuthHeaders();
  const res = await fetch(`${API_BASE}/documents`, {
    method: 'POST',
    headers,
    body: formData
  });
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch (_) {
    throw new Error(`Upload failed: server returned non-JSON response (${res.status})`);
  }
  if (!res.ok) throw new Error(data.error || 'Upload failed');
  return data.document;
}

export async function updateDocument(id, updates) {
  const { res, data } = await safeApiFetch(`${API_BASE}/documents/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(updates)
  });
  if (!res.ok) throw new Error(data.error || 'Update failed');
  return data.document;
}

export async function deleteDocument(id) {
  const { res, data } = await safeApiFetch(`${API_BASE}/documents/${id}`, {
    method: 'DELETE'
  });
  if (!res.ok) throw new Error(data.error || 'Delete failed');
  return true;
}

export async function generateToken({
  documentId,
  expiresInSeconds,
  allowDownload,
  allowPrint,
  userEmail,
  watermarkText
}) {
  const { res, data } = await safeApiFetch(`${API_BASE}/tokens/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      documentId,
      expiresInSeconds,
      allowDownload,
      allowPrint,
      userEmail,
      watermarkText
    })
  });
  if (!res.ok) throw new Error(data.error || 'Token generation failed');
  return data;
}

export async function fetchAnalyticsSummary() {
  const { res, data } = await safeApiFetch(`${API_BASE}/analytics/summary`);
  if (!res.ok) throw new Error(data.error || 'Failed to fetch analytics');
  return data.summary;
}

/** All documents together, for the last 7, 30 or 90 days, compared with the period before. */
export async function fetchAnalyticsOverview(days = 30) {
  const { res, data } = await safeApiFetch(`${API_BASE}/analytics/overview?days=${days}`);
  if (!res.ok) throw new Error(data.error || 'Failed to load analytics');
  return data.overview;
}

/** One document's engagement, for a period (7, 30 or 90 days) or all time when `days` is omitted. */
export async function fetchDocumentAnalytics(id, days = null) {
  const { res, data } = await safeApiFetch(`${API_BASE}/analytics/documents/${id}${days ? `?days=${days}` : ''}`);
  if (!res.ok) throw new Error(data.error || 'Failed to fetch document metrics');
  return data.analytics;
}

export async function fetchLeads(documentId = null) {
  const url = documentId ? `${API_BASE}/leads?documentId=${encodeURIComponent(documentId)}` : `${API_BASE}/leads`;
  const { res, data } = await safeApiFetch(url);
  if (!res.ok) throw new Error(data.error || 'Failed to fetch leads');
  return data.leads;
}

export async function submitLead(payload) {
  const { res, data } = await safeApiFetch(`${API_BASE}/leads`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  if (!res.ok) throw new Error(data.error || 'Failed to submit lead');
  return data.lead;
}

// Viewer telemetry is queued and sent in batches (every few seconds, or when the page is hidden).
const ANALYTICS_URL = `${API_BASE}/analytics/event`;
const ANALYTICS_BATCH_SIZE = 50;
const ANALYTICS_FLUSH_MS = 5000;
const analyticsQueue = [];
let analyticsTimer = null;

function flushAnalytics({ useBeacon = false } = {}) {
  if (analyticsTimer) {
    clearTimeout(analyticsTimer);
    analyticsTimer = null;
  }
  while (analyticsQueue.length) {
    const events = analyticsQueue.splice(0, ANALYTICS_BATCH_SIZE);
    const body = JSON.stringify({ events });
    if (useBeacon && typeof navigator !== 'undefined' && navigator.sendBeacon) {
      // sendBeacon survives page unload; fall through to fetch if the browser refuses it.
      if (navigator.sendBeacon(ANALYTICS_URL, new Blob([body], { type: 'application/json' }))) continue;
    }
    fetch(ANALYTICS_URL, {
      method: 'POST',
      keepalive: true,
      headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
      body
    }).catch(e => console.debug('Telemetry batch skipped:', e.message));
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => flushAnalytics({ useBeacon: true }));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushAnalytics({ useBeacon: true });
  });
}

/** Sends everything queued right now (used when a reader leaves, so the last page's time is not lost). */
export function flushAnalyticsNow() {
  flushAnalytics({ useBeacon: true });
}

export function reportAnalyticsEvent(event) {
  analyticsQueue.push(event);
  if (analyticsQueue.length >= ANALYTICS_BATCH_SIZE) {
    flushAnalytics();
  } else if (!analyticsTimer) {
    analyticsTimer = setTimeout(() => flushAnalytics(), ANALYTICS_FLUSH_MS);
  }
  return Promise.resolve();
}

async function jsonRequest(method, path, body, fallbackError) {
  const { res, data } = await safeApiFetch(`${API_BASE}${path}`, {
    method,
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  if (!res.ok) throw new Error(data.error || fallbackError);
  return data;
}

// Sign-up, billing, data export and erasure
export const fetchAuthConfig = () =>
  jsonRequest('GET', '/auth/config', undefined, 'Failed to load sign-in options').catch(() => ({ selfSignup: false }));
export const signupUser = body =>
  jsonRequest('POST', '/auth/signup', body, 'Could not create the account').then(d => d.user);
export const fetchBilling = () => jsonRequest('GET', '/billing', undefined, 'Failed to load billing');
export const startCheckout = plan => jsonRequest('POST', '/billing/checkout', { plan }, 'Could not start checkout');
export const openBillingPortal = () =>
  jsonRequest('POST', '/billing/portal', undefined, 'Could not open the billing portal');
export const cancelSubscription = () => jsonRequest('POST', '/billing/cancel', undefined, 'Could not cancel the plan');
export const fetchOrganization = () =>
  jsonRequest('GET', '/org', undefined, 'Failed to load the organization').then(d => d.organization);
export const requestOrgDeletion = (confirm, immediate) =>
  jsonRequest('POST', '/org/deletion', { confirm, immediate }, 'Could not schedule the deletion');
export const cancelOrgDeletion = () =>
  jsonRequest('DELETE', '/org/deletion', undefined, 'Could not cancel the deletion');
export const eraseLeadsByEmail = email =>
  jsonRequest('DELETE', `/leads?email=${encodeURIComponent(email)}`, undefined, 'Could not erase the leads');
/** A plain link: the browser downloads the ZIP using the session cookie. */
export const ORG_EXPORT_URL = `${API_BASE}/org/export`;

// Team
export const fetchMembers = () =>
  jsonRequest('GET', '/org/members', undefined, 'Failed to load members').then(d => d.members);
export const addMember = member =>
  jsonRequest('POST', '/org/members', member, 'Failed to add member').then(d => d.member);
export const changeMemberRole = (userId, role) =>
  jsonRequest('PATCH', `/org/members/${encodeURIComponent(userId)}`, { role }, 'Failed to change role');
export const removeMember = userId =>
  jsonRequest('DELETE', `/org/members/${encodeURIComponent(userId)}`, undefined, 'Failed to remove member');

// Webhooks
export const fetchWebhooks = () =>
  jsonRequest('GET', '/webhooks', undefined, 'Failed to load webhooks').then(d => d.webhooks);
export const fetchWebhookEvents = () =>
  jsonRequest('GET', '/webhooks/events', undefined, 'Failed to load events').then(d => d.events);
export const createWebhook = hook =>
  jsonRequest('POST', '/webhooks', hook, 'Failed to create webhook').then(d => d.webhook);
export const updateWebhook = (id, patch) =>
  jsonRequest('PATCH', `/webhooks/${encodeURIComponent(id)}`, patch, 'Failed to update webhook').then(d => d.webhook);
export const deleteWebhook = id =>
  jsonRequest('DELETE', `/webhooks/${encodeURIComponent(id)}`, undefined, 'Failed to delete webhook');
export const testWebhook = id =>
  jsonRequest('POST', `/webhooks/${encodeURIComponent(id)}/test`, undefined, 'Failed to send test event');
export const fetchWebhookDeliveries = id =>
  jsonRequest('GET', `/webhooks/${encodeURIComponent(id)}/deliveries`, undefined, 'Failed to load deliveries').then(
    d => d.deliveries
  );

// Activity log
export const fetchAudit = ({ limit = 50, before = null } = {}) =>
  jsonRequest('GET', `/audit?limit=${limit}${before ? `&before=${before}` : ''}`, undefined, 'Failed to load activity');

export async function fetchApiKeys() {
  const { res, data } = await safeApiFetch(`${API_BASE}/apikeys`);
  if (!res.ok) throw new Error(data.error || 'Failed to fetch API keys');
  return data.apiKeys;
}

export async function createApiKey(name, scopes) {
  const { res, data } = await safeApiFetch(`${API_BASE}/apikeys`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(scopes ? { name, scopes } : { name })
  });
  if (!res.ok) throw new Error(data.error || 'Failed to create API key');
  return data.apiKey;
}

/** Per-key access audit: permissions, whether each client is connected, request and source counts. */
export async function fetchApiKeyAudit() {
  const { res, data } = await safeApiFetch(`${API_BASE}/apikeys/audit`);
  if (!res.ok) throw new Error(data.error || 'Failed to load the access audit');
  return data;
}

/** Where one key was used from, and its recent requests. */
export async function fetchApiKeyActivity(id) {
  const { res, data } = await safeApiFetch(`${API_BASE}/apikeys/${id}/activity?limit=25`);
  if (!res.ok) throw new Error(data.error || 'Failed to load key activity');
  return data;
}

/** Renames a key and/or changes its permissions. Administrators only. */
export async function updateApiKey(id, patch) {
  const { res, data } = await safeApiFetch(`${API_BASE}/apikeys/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch)
  });
  if (!res.ok) throw new Error(data.error || 'Failed to update API key');
  return data.apiKey;
}

export async function deleteApiKey(id) {
  const { res, data } = await safeApiFetch(`${API_BASE}/apikeys/${id}`, {
    method: 'DELETE'
  });
  if (!res.ok) throw new Error(data.error || 'Failed to revoke API key');
  return true;
}

/** The organization's token-signing secrets: { mode, secrets, platformKeyAcceptedUntil } (previews only). */
export async function fetchSigningSecrets() {
  const { res, data } = await safeApiFetch(`${API_BASE}/signing-secrets`);
  if (!res.ok) throw new Error(data.error || 'Failed to load signing secrets');
  return data;
}

/** Generates a new active secret. The full value is in the result once and cannot be fetched again. */
export async function createSigningSecret() {
  const { res, data } = await safeApiFetch(`${API_BASE}/signing-secrets`, { method: 'POST' });
  if (!res.ok) throw new Error(data.error || 'Failed to generate signing secret');
  return data.signingSecret;
}

export async function deleteSigningSecret(id) {
  const { res, data } = await safeApiFetch(`${API_BASE}/signing-secrets/${id}`, { method: 'DELETE' });
  if (!res.ok) throw new Error(data.error || 'Failed to revoke signing secret');
  return true;
}

export function getViewUrl(documentId, token = null) {
  let url = `${API_BASE}/documents/${documentId}/view`;
  if (token) url += `?token=${encodeURIComponent(token)}`;
  return url;
}

export function getDownloadUrl(documentId, token = null) {
  let url = `${API_BASE}/documents/${documentId}/download`;
  if (token) url += `?token=${encodeURIComponent(token)}`;
  return url;
}

export async function loginWithGoogle(payload = {}) {
  const body =
    typeof payload === 'string'
      ? { credential: payload }
      : { credential: payload.credential, rememberMe: payload.rememberMe !== false };
  const { res, data } = await safeApiFetch(`${API_BASE}/auth/google`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });

  if (!res.ok) {
    throw new Error(data.error || 'Google authentication failed');
  }
  return data;
}

export async function loginUser(email, password, rememberMe = true) {
  const trimmed = (email || '').trim().toLowerCase();
  const { res, data } = await safeApiFetch(`${API_BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: trimmed, password, rememberMe: Boolean(rememberMe) })
  });

  if (!res.ok) {
    throw new Error(data.error || 'Login failed');
  }
  return data;
}

export async function fetchCurrentUser() {
  try {
    const { res, data } = await safeApiFetch(`${API_BASE}/auth/me`);
    if (res.ok && data.user) {
      return data.user;
    }
    return null;
  } catch (_) {
    return null;
  }
}

export async function logoutUser() {
  try {
    await fetch(`${API_BASE}/auth/logout`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: getAuthHeaders()
    });
  } catch (_) {}
  return true;
}
