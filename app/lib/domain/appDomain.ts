/**
 * Host-based app domain for the 3-site architecture (single Next.js deploy).
 * Edge-safe — no Node / Prisma / server-only imports.
 */

export type AppDomain = "retail" | "partner" | "sandbox";

export const MAP_DOMAIN_HEADER = "x-map-domain";
export const MAP_DOMAIN_COOKIE = "map_domain";
export const MAP_DOMAIN_QUERY = "__domain";

export const RETAIL_SITE_HOST = "mapesim.com";
export const PARTNER_SITE_HOST = "partneresim.com";
export const SANDBOX_SITE_HOST = "mapesim.store";

export const RETAIL_SITE_ORIGIN = `https://${RETAIL_SITE_HOST}`;
export const PARTNER_SITE_ORIGIN = `https://${PARTNER_SITE_HOST}`;
export const SANDBOX_SITE_ORIGIN = `https://${SANDBOX_SITE_HOST}`;

const RETAIL_HOSTS = new Set([
  RETAIL_SITE_HOST,
  `www.${RETAIL_SITE_HOST}`,
]);
const PARTNER_HOSTS = new Set([
  PARTNER_SITE_HOST,
  `www.${PARTNER_SITE_HOST}`,
]);
const SANDBOX_HOSTS = new Set([
  SANDBOX_SITE_HOST,
  `www.${SANDBOX_SITE_HOST}`,
]);

export function stripPort(host: string): string {
  const raw = host.trim().toLowerCase();
  if (!raw) return "";
  // IPv6 [::1]:3000
  if (raw.startsWith("[")) {
    const end = raw.indexOf("]");
    if (end >= 0) return raw.slice(0, end + 1);
  }
  const colon = raw.lastIndexOf(":");
  if (colon > 0 && raw.includes(".")) {
    return raw.slice(0, colon);
  }
  // localhost:3000
  if (colon > 0 && !raw.includes(".")) {
    return raw.slice(0, colon);
  }
  return raw;
}

export function isLocalDevHost(host: string | null | undefined): boolean {
  const h = stripPort(host ?? "");
  return (
    h === "localhost" ||
    h === "127.0.0.1" ||
    h === "[::1]" ||
    h === "::1"
  );
}

/** True when NODE_ENV is exactly production (PM2 / VPS). */
export function isProductionNodeEnv(
  env: { NODE_ENV?: string | undefined } | NodeJS.ProcessEnv = typeof process !==
  "undefined"
    ? process.env
    : {}
): boolean {
  return (env.NODE_ENV ?? "").trim() === "production";
}

/**
 * Loopback / PM2 internal bind host (localhost, 127.0.0.1, ::1), with or without
 * ports like :3001 / :3002 / :3003.
 */
export function isLoopbackOrInternalBindHost(
  host: string | null | undefined
): boolean {
  return isLocalDevHost(host);
}

/**
 * Resolve a configured public origin from env (APP_BASE_URL, etc.).
 * Production never returns loopback/bind origins; public hosts prefer HTTPS.
 */
export function resolveConfiguredPublicOrigin(
  raw: string | null | undefined,
  fallbackOrigin: string,
  env: { NODE_ENV?: string | undefined } | NodeJS.ProcessEnv = typeof process !==
  "undefined"
    ? process.env
    : {}
): string {
  const fallback = (fallbackOrigin || RETAIL_SITE_ORIGIN).replace(/\/$/, "");
  const value = (raw ?? "").trim();
  if (!value) return fallback;
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return fallback;
    }
    if (
      isProductionNodeEnv(env) &&
      isLoopbackOrInternalBindHost(parsed.hostname)
    ) {
      return fallback;
    }
    if (isProductionNodeEnv(env) && !isLoopbackOrInternalBindHost(parsed.hostname)) {
      // Public production site — never emit http:// (Nginx terminates TLS).
      return `https://${parsed.hostname}`;
    }
    return parsed.origin;
  } catch {
    return fallback;
  }
}

/** Canonical HTTPS origin for an app domain (never loopback). */
export function canonicalPublicOriginForDomain(domain: AppDomain): string {
  if (domain === "partner") return PARTNER_SITE_ORIGIN;
  if (domain === "sandbox") return SANDBOX_SITE_ORIGIN;
  return RETAIL_SITE_ORIGIN;
}

/** Normalize host or hostname-like query value → AppDomain | null. */
export function parseAppDomainToken(
  raw: string | null | undefined
): AppDomain | null {
  const value = (raw ?? "").trim().toLowerCase();
  if (!value) return null;
  const host = stripPort(value.replace(/^https?:\/\//, "").split("/")[0] ?? "");
  if (
    host === "retail" ||
    host === "mapesim" ||
    RETAIL_HOSTS.has(host)
  ) {
    return "retail";
  }
  if (
    host === "partner" ||
    host === "b2b" ||
    PARTNER_HOSTS.has(host)
  ) {
    return "partner";
  }
  if (
    host === "sandbox" ||
    host === "store" ||
    host === "demo" ||
    SANDBOX_HOSTS.has(host)
  ) {
    return "sandbox";
  }
  return null;
}

export function resolveAppDomainFromHost(
  host: string | null | undefined
): AppDomain {
  const h = stripPort(host ?? "");
  if (!h || isLocalDevHost(h)) return "retail";
  if (PARTNER_HOSTS.has(h)) return "partner";
  if (SANDBOX_HOSTS.has(h)) return "sandbox";
  if (RETAIL_HOSTS.has(h)) return "retail";
  // Unknown production host → retail (safe default).
  return "retail";
}

/** partneresim.com + mapesim.store share B2B chrome (not mapesim.com retail). */
export function isB2bPortalDomain(domain: AppDomain): boolean {
  return domain === "partner" || domain === "sandbox";
}

/**
 * Map a live `/partner/*` path to the sandbox portal equivalent.
 * Used so mapesim.store never serves retail-looking `/partner` chrome.
 */
export function partnerPathToSandboxPath(pathname: string): string | null {
  const path = (pathname || "").split("?")[0] || "";
  if (path === "/partner" || path === "/partner/") return "/sandbox";
  if (path === "/partner/orders" || path.startsWith("/partner/orders/")) {
    return `/sandbox/orders${path.slice("/partner/orders".length)}`;
  }
  if (path === "/partner/wallet" || path.startsWith("/partner/wallet/")) {
    return `/sandbox/wallet${path.slice("/partner/wallet".length)}`;
  }
  if (path === "/partner/countries" || path.startsWith("/partner/countries/")) {
    return `/sandbox/catalog${path.slice("/partner/countries".length)}`;
  }
  if (path === "/partner/docs" || path.startsWith("/partner/docs/")) {
    return `/sandbox/docs${path.slice("/partner/docs".length)}`;
  }
  if (path === "/partner/account" || path.startsWith("/partner/account/")) {
    return `/sandbox/account${path.slice("/partner/account".length)}`;
  }
  if (path === "/partner/buy" || path.startsWith("/partner/buy/")) {
    return "/sandbox/catalog";
  }
  if (path === "/partner/profile" || path.startsWith("/partner/profile/")) {
    return "/sandbox/account";
  }
  if (path === "/partner/security" || path.startsWith("/partner/security/")) {
    return "/sandbox/account";
  }
  if (path === "/partner/sales" || path.startsWith("/partner/sales/")) {
    return "/sandbox/orders?tab=performance";
  }
  if (path.startsWith("/partner/")) return "/sandbox";
  return null;
}

/**
 * Resolve domain for a request: query override → cookie → host.
 * Used by middleware (and mirrored for server reads via header).
 */
export function resolveAppDomain(input: {
  host?: string | null;
  queryDomain?: string | null;
  cookieDomain?: string | null;
}): AppDomain {
  return (
    parseAppDomainToken(input.queryDomain) ??
    parseAppDomainToken(input.cookieDomain) ??
    resolveAppDomainFromHost(input.host)
  );
}

/** Edge-safe domain resolve from an Auth.js / NextRequest-like object. */
export function resolveAppDomainFromRequest(request: {
  headers: Headers;
  nextUrl: { pathname: string; searchParams: URLSearchParams };
  cookies?: { get: (name: string) => { value: string } | undefined };
}): AppDomain {
  const host = (
    request.headers.get("x-forwarded-host") ||
    request.headers.get("host") ||
    ""
  )
    .split(",")[0]
    .trim();
  return resolveAppDomain({
    host,
    queryDomain: request.nextUrl.searchParams.get(MAP_DOMAIN_QUERY),
    cookieDomain: request.cookies?.get(MAP_DOMAIN_COOKIE)?.value ?? null,
  });
}

/**
 * Real browser origin for redirects/rewrites.
 * Auth.js `reqWithEnvURL` replaces `nextUrl` with AUTH_URL/NEXTAUTH_URL
 * (often mapesim.com) — never trust that origin for partner/sandbox hosts.
 * Production never returns localhost / 127.0.0.1 / :300x bind origins.
 */
export function resolveRequestPublicOrigin(
  request: {
    headers: Headers;
    nextUrl: { protocol?: string; origin?: string };
  },
  opts?: { domain?: AppDomain }
): string {
  const production = isProductionNodeEnv();
  const domain =
    opts?.domain ??
    parseAppDomainToken(request.headers.get(MAP_DOMAIN_HEADER)) ??
    "retail";
  const host = (
    request.headers.get("x-forwarded-host") ||
    request.headers.get("host") ||
    ""
  )
    .split(",")[0]
    .trim();

  if (!host || (production && isLoopbackOrInternalBindHost(host))) {
    if (production) {
      return canonicalPublicOriginForDomain(domain);
    }
    const fallback = request.nextUrl.origin || RETAIL_SITE_ORIGIN;
    try {
      const parsed = new URL(fallback);
      if (isLoopbackOrInternalBindHost(parsed.hostname)) {
        return fallback; // local DX — allow
      }
      return parsed.origin;
    } catch {
      return RETAIL_SITE_ORIGIN;
    }
  }

  const xfProto = (request.headers.get("x-forwarded-proto") || "")
    .split(",")[0]
    .trim()
    .toLowerCase();
  // Production public hosts: always https (TLS at Nginx). Local DX may use http.
  const proto =
    production && !isLoopbackOrInternalBindHost(host)
      ? "https"
      : xfProto === "http" || xfProto === "https"
        ? xfProto
        : isLocalDevHost(host)
          ? "http"
          : "https";
  return `${proto}://${host}`;
}

/** Build a same-site URL on the real public host (not AUTH_URL). */
export function publicUrlForRequest(
  request: {
    headers: Headers;
    nextUrl: { protocol?: string; origin?: string; pathname: string; search: string };
  },
  pathname: string,
  search?: string,
  opts?: { domain?: AppDomain }
): URL {
  const origin = resolveRequestPublicOrigin(request, opts);
  const path = pathname.startsWith("/") ? pathname : `/${pathname}`;
  const qs =
    search === undefined
      ? ""
      : search
        ? search.startsWith("?")
          ? search
          : `?${search}`
        : "";
  return new URL(`${path}${qs}`, origin);
}

/** True when the path is the B2B marketing/landing surface (rewritten `/` or `/partner`). */
export function isPartnerLandingPath(pathname: string): boolean {
  const path = (pathname || "/").split("?")[0].split("#")[0] || "/";
  return path === "/" || path === "/partner";
}

/** Public origin for cross-domain redirects (docs → partner portal). */
export function publicOriginForDomain(
  domain: AppDomain,
  opts?: { requestHost?: string | null; proto?: string | null }
): string {
  const host = (opts?.requestHost ?? "").split(",")[0]?.trim() ?? "";
  if (isLocalDevHost(host)) {
    // Production must never emit loopback origins even if Host is the PM2 bind.
    if (isProductionNodeEnv()) {
      return canonicalPublicOriginForDomain(domain);
    }
    const proto =
      (opts?.proto ?? "http").split(",")[0]?.trim().toLowerCase() === "https"
        ? "https"
        : "http";
    return `${proto}://${host}`;
  }
  return canonicalPublicOriginForDomain(domain);
}

/**
 * Auth callback allowlist — apex + www for all three public sites.
 * www is included so Auth.js redirect/callback cookies on www hosts are not
 * rejected; prefer Nginx www→apex redirects in production to avoid split
 * `__Host-` sessions between www and apex.
 */
export function multiDomainAllowedOrigins(): string[] {
  return [
    RETAIL_SITE_ORIGIN,
    `https://www.${RETAIL_SITE_HOST}`,
    PARTNER_SITE_ORIGIN,
    `https://www.${PARTNER_SITE_HOST}`,
    SANDBOX_SITE_ORIGIN,
    `https://www.${SANDBOX_SITE_HOST}`,
  ];
}
