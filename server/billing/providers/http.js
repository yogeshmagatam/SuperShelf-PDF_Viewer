/** Small fetch wrapper for payment-provider REST APIs. Errors carry the provider's message. */
export async function providerRequest(provider, url, { method = 'GET', headers = {}, body } = {}) {
  let res;
  try {
    res = await fetch(url, { method, headers, body, signal: AbortSignal.timeout(15_000) });
  } catch (err) {
    throw Object.assign(new Error(`${provider} is unreachable: ${err.message}`), { status: 502 });
  }
  const text = await res.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text.slice(0, 200) };
  }
  if (!res.ok) {
    const message = data?.error?.message || data?.error?.description || `HTTP ${res.status}`;
    throw Object.assign(new Error(`${provider} rejected the request: ${message}`), {
      status: 502,
      providerStatus: res.status
    });
  }
  return data;
}
