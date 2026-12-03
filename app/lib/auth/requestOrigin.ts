import "server-only";

import { headers } from "next/headers";
import {
  MAP_DOMAIN_HEADER,
  canonicalPublicOriginForDomain,
  isLoopbackOrInternalBindHost,
  isProductionNodeEnv,
  parseAppDomainToken,
  type AppDomain,
} from "@/app/lib/domain/appDomain";

/**
 * Best-effort current request origin for same-site callbackUrl allowlisting.
 * Uses forwarded host/proto when present (Cloudflare tunnel / reverse proxy).
 * Production never returns localhost / 127.0.0.1 / :300x PM2 bind origins.
 */
export async function readRequestOrigin(): Promise<string | null> {
  const h = await headers();
  const host = (h.get("x-forwarded-host") || h.get("host") || "")
    .split(",")[0]
    .trim();
  if (
    !host ||
    host.includes("://") ||
    host.includes("\\") ||
    host.includes("/") ||
    host.includes(" ")
  ) {
    return null;
  }

  const domain: AppDomain =
    parseAppDomainToken(h.get(MAP_DOMAIN_HEADER)) ??
    parseAppDomainToken(h.get("x-map-domain")) ??
    "retail";

  // Production + bind Host (missing X-Forwarded-Host): use canonical public origin
  // for the resolved app domain so auth redirects never target localhost:300x.
  if (isProductionNodeEnv() && isLoopbackOrInternalBindHost(host)) {
    return canonicalPublicOriginForDomain(domain);
  }

  const xfProto = (h.get("x-forwarded-proto") || "")
    .split(",")[0]
    .trim()
    .toLowerCase();
  // Production public hosts: always https (TLS terminates at Nginx).
  const proto =
    isProductionNodeEnv() && !isLoopbackOrInternalBindHost(host)
      ? "https"
      : xfProto === "http" || xfProto === "https"
        ? xfProto
        : "http";
  if (proto !== "http" && proto !== "https") return null;
  return `${proto}://${host}`;
}
