import dns from 'dns/promises';
import net from 'net';
import { config } from '../config.js';

/** True for loopback, private, link-local, unique-local, CGNAT, metadata and other non-public addresses. */
export function isPrivateAddress(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return (
      a === 0 || a === 10 || a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||     // carrier-grade NAT
      (a === 169 && b === 254) ||               // link-local, cloud metadata
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0) ||
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224                                  // multicast and reserved
    );
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    const mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateAddress(mapped[1]);
    return (
      lower === '::' || lower === '::1' ||
      lower.startsWith('fc') || lower.startsWith('fd') ||      // unique local
      /^fe[89ab]/.test(lower) ||                               // link-local
      lower.startsWith('ff')                                   // multicast
    );
  }
  return true; // not an IP at all: refuse
}

/**
 * Validates a webhook target. In production it must be https and resolve only to public
 * addresses, so a webhook cannot be used to reach internal services (SSRF).
 * Note: the check happens just before each delivery; DNS can still change between the check
 * and the connection, so also keep the server on a network that cannot reach internal hosts.
 * @returns {Promise<URL>} the parsed URL
 */
export async function assertSafeWebhookUrl(rawUrl) {
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    throw Object.assign(new Error('Webhook URL is not valid'), { status: 400 });
  }
  if (url.username || url.password) {
    throw Object.assign(new Error('Webhook URL must not contain credentials'), { status: 400 });
  }
  if (config.allowPrivateWebhookTargets) {
    if (!['http:', 'https:'].includes(url.protocol)) {
      throw Object.assign(new Error('Webhook URL must start with http:// or https://'), { status: 400 });
    }
    return url;
  }
  if (url.protocol !== 'https:') {
    throw Object.assign(new Error('Webhook URL must use https://'), { status: 400 });
  }
  const host = url.hostname.replace(/^\[|\]$/g, '');
  const addresses = net.isIP(host) ? [host] : (await dns.lookup(host, { all: true }).catch(() => [])).map(a => a.address);
  if (!addresses.length) {
    throw Object.assign(new Error('Webhook host could not be resolved'), { status: 400 });
  }
  if (addresses.some(isPrivateAddress)) {
    throw Object.assign(new Error('Webhook URL must point to a public address'), { status: 400 });
  }
  return url;
}
