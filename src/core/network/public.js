import { isIP } from "node:net";
import { asErrorInfo, createGoSeekError } from "../errors.js";
import { assertValidTimeout, assertValidUrl } from "./validation.js";

const DEFAULT_IPV4_URL = "https://api4.ipify.org?format=json";
const DEFAULT_IPV6_URL = "https://api6.ipify.org?format=json";
const DEFAULT_GEO_BASE_URL = "https://ipwho.is/";

/**
 * Fetch JSON from a URL with a strict timeout.
 * @param {string} url
 * @param {number} timeoutMs
 * @returns {Promise<Record<string, unknown>>}
 */
async function fetchJson(url, timeoutMs) {
  const response = await fetch(url, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!response.ok) {
    throw createGoSeekError(`HTTP ${response.status} from ${url}`, {
      code: "PUBLIC_NETWORK_ERROR"
    });
  }
  const body = await response.json();
  if (!body || typeof body !== "object") {
    throw createGoSeekError(`Unexpected JSON payload from ${url}`, {
      code: "PUBLIC_NETWORK_ERROR"
    });
  }
  return /** @type {Record<string, unknown>} */ (body);
}

/**
 * Extract and validate an IPv4 or IPv6 address from a JSON response.
 * @param {Record<string, unknown>} payload
 * @param {4 | 6} expectedVersion
 * @returns {string}
 */
function extractIp(payload, expectedVersion) {
  const candidate = typeof payload.ip === "string"
    ? payload.ip.trim()
    : typeof payload.address === "string"
      ? payload.address.trim()
      : "";
  if (isIP(candidate) !== expectedVersion) {
    throw createGoSeekError(`Endpoint did not return a valid IPv${expectedVersion} address.`, {
      code: "PUBLIC_NETWORK_ERROR"
    });
  }
  return candidate;
}

/**
 * Fetch the host's public IPv4 and/or IPv6 addresses via outbound HTTPS.
 * Only called when explicitly invoked by the caller.
 * @param {{
 *   family?: "IPv4" | "IPv6" | "both",
 *   ipv4Url?: string,
 *   ipv6Url?: string,
 *   timeout?: number
 * }} [options]
 */
export async function getPublicIp(options = {}) {
  const {
    family = "both",
    ipv4Url = DEFAULT_IPV4_URL,
    ipv6Url = DEFAULT_IPV6_URL,
    timeout
  } = options;

  if (family !== "IPv4" && family !== "IPv6" && family !== "both") {
    throw createGoSeekError('Expected family to be "IPv4", "IPv6", or "both".', {
      code: "INVALID_INPUT"
    });
  }

  const timeoutMs = assertValidTimeout(timeout, 8000);
  if (family === "IPv4" || family === "both") assertValidUrl(ipv4Url);
  if (family === "IPv6" || family === "both") assertValidUrl(ipv6Url);

  /** @type {{ ipv4?: { available: boolean, data?: string, error?: string }, ipv6?: { available: boolean, data?: string, error?: string } }} */
  const result = {};

  const tasks = [];
  if (family === "IPv4" || family === "both") {
    tasks.push(
      fetchJson(ipv4Url, timeoutMs)
        .then((data) => { result.ipv4 = { available: true, data: extractIp(data, 4) }; })
        .catch((err) => { result.ipv4 = asErrorInfo(err); })
    );
  }
  if (family === "IPv6" || family === "both") {
    tasks.push(
      fetchJson(ipv6Url, timeoutMs)
        .then((data) => { result.ipv6 = { available: true, data: extractIp(data, 6) }; })
        .catch((err) => { result.ipv6 = asErrorInfo(err); })
    );
  }

  await Promise.all(tasks);
  return result;
}

/**
 * Fetch public network information: public IPv4, public IPv6, geolocation, ISP, ASN, and country.
 * Uses free no-key defaults (configurable via options) and is only called on explicit invocation.
 * @param {{
 *   ipv4Url?: string,
 *   ipv6Url?: string,
 *   geoUrl?: string,
 *   includeIpv6?: boolean,
 *   includeGeo?: boolean,
 *   timeout?: number
 * }} [options]
 */
export async function getPublicNetworkInfo(options = {}) {
  const {
    ipv4Url = DEFAULT_IPV4_URL,
    ipv6Url = DEFAULT_IPV6_URL,
    geoUrl,
    includeIpv6 = true,
    includeGeo = true,
    timeout
  } = options;

  const timeoutMs = assertValidTimeout(timeout, 8000);
  if (geoUrl !== undefined) assertValidUrl(geoUrl);

  const ipResult = await getPublicIp({
    family: includeIpv6 ? "both" : "IPv4",
    ipv4Url,
    ipv6Url,
    timeout: timeoutMs
  });

  const primaryIp =
    (ipResult.ipv4?.available && ipResult.ipv4.data) ||
    (ipResult.ipv6?.available && ipResult.ipv6.data) ||
    null;

  /** @type {{ available: boolean, data?: Record<string, unknown>, error?: string }} */
  let geolocation = { available: false, error: "Geolocation lookup disabled." };
  /** @type {{ available: boolean, data?: Record<string, unknown>, error?: string }} */
  let isp = { available: false, error: "ISP lookup disabled." };
  /** @type {{ available: boolean, data?: Record<string, unknown>, error?: string }} */
  let asn = { available: false, error: "ASN lookup disabled." };
  /** @type {{ available: boolean, data?: Record<string, unknown>, error?: string }} */
  let country = { available: false, error: "Country lookup disabled." };

  if (includeGeo) {
    if (!primaryIp && !geoUrl) {
      const err = asErrorInfo("No public IP available for geolocation lookup.");
      geolocation = err;
      isp = err;
      asn = err;
      country = err;
    } else {
      try {
        const targetGeoUrl = geoUrl ?? `${DEFAULT_GEO_BASE_URL}${encodeURIComponent(primaryIp ?? "")}`;
        const data = await fetchJson(targetGeoUrl, timeoutMs);
        if (data.success === false) {
          throw createGoSeekError(String(data.message ?? "Geolocation service returned an error."), {
            code: "PUBLIC_NETWORK_ERROR"
          });
        }

        const conn = /** @type {Record<string, unknown>} */ (
          data.connection && typeof data.connection === "object" ? data.connection : {}
        );
        const tz = /** @type {Record<string, unknown>} */ (
          data.timezone && typeof data.timezone === "object" ? data.timezone : {}
        );

        geolocation = {
          available: true,
          data: {
            ip: typeof data.ip === "string" ? data.ip : primaryIp,
            city: typeof data.city === "string" ? data.city : null,
            region: typeof data.region === "string" ? data.region : null,
            country: typeof data.country === "string" ? data.country : null,
            countryCode: typeof data.country_code === "string" ? data.country_code : null,
            postal: typeof data.postal === "string" ? data.postal : null,
            latitude: typeof data.latitude === "number" ? data.latitude : null,
            longitude: typeof data.longitude === "number" ? data.longitude : null,
            timezone: typeof tz.id === "string" ? tz.id : (typeof data.timezone === "string" ? data.timezone : null)
          }
        };

        const ispName = typeof conn.isp === "string" ? conn.isp : (typeof data.isp === "string" ? data.isp : null);
        const ispOrg = typeof conn.org === "string" ? conn.org : (typeof data.org === "string" ? data.org : null);
        const ispDomain = typeof conn.domain === "string" ? conn.domain : null;
        isp = {
          available: Boolean(ispName || ispOrg || ispDomain),
          data: {
            name: ispName,
            organization: ispOrg,
            domain: ispDomain
          }
        };

        const rawAsn = conn.asn ?? data.asn ?? null;
        const hasAsn = rawAsn !== null && rawAsn !== undefined && rawAsn !== "";
        const parsedAsn = hasAsn ? Number(rawAsn) : NaN;
        asn = {
          available: hasAsn,
          data: {
            number: hasAsn ? (Number.isFinite(parsedAsn) ? parsedAsn : String(rawAsn)) : null,
            organization: ispOrg
          }
        };

        country = {
          available: typeof data.country === "string" || typeof data.country_code === "string",
          data: {
            name: typeof data.country === "string" ? data.country : null,
            code: typeof data.country_code === "string" ? data.country_code : null,
            continent: typeof data.continent === "string" ? data.continent : null,
            continentCode: typeof data.continent_code === "string" ? data.continent_code : null
          }
        };
      } catch (error) {
        const err = asErrorInfo(error);
        geolocation = err;
        isp = err;
        asn = err;
        country = err;
      }
    }
  }

  return {
    ipv4: ipResult.ipv4 ?? { available: false, error: "IPv4 lookup skipped." },
    ipv6: ipResult.ipv6 ?? { available: false, error: "IPv6 lookup skipped." },
    geolocation,
    isp,
    asn,
    country,
    metadata: { collectedAt: new Date().toISOString() }
  };
}
