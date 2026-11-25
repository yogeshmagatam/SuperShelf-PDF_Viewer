import { config } from '../config.js';

/**
 * Where a reader is, as { country: 'IN', city: 'Hyderabad' } (either may be null). It is worked out
 * from headers the hosting edge adds, and nothing here reads or keeps the IP address itself.
 *
 * Which headers to believe is a setting (GEO_HEADERS): a client can send any header it likes, so only
 * those of the edge that really is in front of this server may be read. On Vercel-to-Render, for
 * example, Cloudflare's header would describe Vercel's server rather than the reader.
 */
const EDGES = {
  vercel: { country: 'x-vercel-ip-country', city: 'x-vercel-ip-city' },
  cloudflare: { country: 'cf-ipcountry', city: 'cf-ipcity' }
};

/** Codes edges use for "unknown" (XX) and the Tor network (T1). */
const NOT_A_COUNTRY = new Set(['XX', 'T1']);

function cleanCountry(value) {
  const code = String(value || '')
    .trim()
    .toUpperCase();
  return /^[A-Z]{2}$/.test(code) && !NOT_A_COUNTRY.has(code) ? code : null;
}

/** Vercel percent-encodes city names; Cloudflare sends raw UTF-8, which Node hands over as latin1. */
function cleanCity(value) {
  if (!value) return null;
  let city = Buffer.from(String(value), 'latin1').toString('utf8');
  try {
    city = decodeURIComponent(city);
  } catch {
    // Not percent-encoded: use it as it came.
  }
  city = city.replace(/\p{Cc}/gu, '').trim();
  return city && city.length <= 100 ? city : null;
}

/** Canonical IANA time zone -> country, built once from the runtime's own CLDR data. */
let zoneCountries = null;
function zoneTable() {
  if (zoneCountries) return zoneCountries;
  zoneCountries = new Map();
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  for (const a of letters) {
    for (const b of letters) {
      const tag = `und-${a}${b}`;
      // Skip codes that are only aliases of a current one (UK, SU, DD, ...).
      if (Intl.getCanonicalLocales(tag)[0] !== tag) continue;
      const locale = new Intl.Locale(tag);
      for (const zone of locale.getTimeZones?.() ?? locale.timeZones ?? []) {
        if (!zoneCountries.has(zone)) zoneCountries.set(zone, a + b);
      }
    }
  }
  return zoneCountries;
}

function countryForTimeZone(timeZone) {
  if (!timeZone) return null;
  try {
    const canonical = new Intl.DateTimeFormat('en', { timeZone }).resolvedOptions().timeZone;
    return zoneTable().get(canonical) ?? null;
  } catch {
    return null; // not a time zone
  }
}

/**
 * The reader's location for a request. Without edge headers (local development, or a host that adds
 * none) the browser's time zone still gives the country; a city cannot be known that way.
 */
export function locate(req, timeZone = null, edgeName = config.geoHeaders) {
  const edge = EDGES[edgeName];
  const country = edge ? cleanCountry(req.headers[edge.country]) : null;
  if (country) return { country, city: cleanCity(req.headers[edge.city]) };
  return { country: countryForTimeZone(timeZone), city: null };
}
