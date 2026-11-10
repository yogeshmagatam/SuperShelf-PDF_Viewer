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
      throw new Error(`SuperShelf backend is unreachable (${res.status || 'offline'}). Please ensure the backend server is running on port 4000.`);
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

export async function generateToken({ documentId, expiresInSeconds, allowDownload, allowPrint, userEmail, watermarkText }) {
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

export async function fetchDocumentAnalytics(id) {
  const { res, data } = await safeApiFetch(`${API_BASE}/analytics/documents/${id}`);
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

export async function reportAnalyticsEvent(event) {
  try {
    await fetch(`${API_BASE}/analytics/event`, {
      method: 'POST',
      headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(event)
    });
  } catch (e) {
    console.debug('Telemetry event skipped:', e.message);
  }
}

export async function askAiChat(documentId, question, conversationHistory = [], token = null) {
  const { res, data } = await safeApiFetch(`${API_BASE}/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ documentId, question, conversationHistory, ...(token ? { token } : {}) })
  });
  if (!res.ok) throw new Error(data.error || 'AI Chat failed');
  return data;
}

export async function fetchApiKeys() {
  const { res, data } = await safeApiFetch(`${API_BASE}/apikeys`);
  if (!res.ok) throw new Error(data.error || 'Failed to fetch API keys');
  return data.apiKeys;
}

export async function createApiKey(name) {
  const { res, data } = await safeApiFetch(`${API_BASE}/apikeys`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name })
  });
  if (!res.ok) throw new Error(data.error || 'Failed to create API key');
  return data.apiKey;
}

export async function deleteApiKey(id) {
  const { res, data } = await safeApiFetch(`${API_BASE}/apikeys/${id}`, {
    method: 'DELETE'
  });
  if (!res.ok) throw new Error(data.error || 'Failed to revoke API key');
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
  const body = typeof payload === 'string'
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
