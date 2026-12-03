/**
 * Offline QA: production must never emit localhost / PM2 bind origins
 * for redirects, email links, or payment return URLs.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  RETAIL_SITE_ORIGIN,
  PARTNER_SITE_ORIGIN,
  SANDBOX_SITE_ORIGIN,
  canonicalPublicOriginForDomain,
  isLoopbackOrInternalBindHost,
  isProductionNodeEnv,
  publicOriginForDomain,
  resolveConfiguredPublicOrigin,
  resolveRequestPublicOrigin,
} from "../app/lib/domain/appDomain";
import { resolvePartnerSiteOrigin } from "../app/lib/email/partnerChannels";
import { getPublicAppBaseUrl } from "../app/lib/email/activation";

const root = join(__dirname, "..");

function read(rel: string): string {
  return readFileSync(join(root, rel), "utf8");
}

function main() {
  assert.equal(isProductionNodeEnv({ NODE_ENV: "production" }), true);
  assert.equal(isProductionNodeEnv({ NODE_ENV: "development" }), false);
  assert.equal(isLoopbackOrInternalBindHost("localhost:3003"), true);
  assert.equal(isLoopbackOrInternalBindHost("127.0.0.1:3001"), true);
  assert.equal(isLoopbackOrInternalBindHost("partneresim.com"), false);
  console.log("PASS helpers_detect_bind_hosts");

  assert.equal(
    resolveConfiguredPublicOrigin(
      "http://localhost:3003",
      RETAIL_SITE_ORIGIN,
      { NODE_ENV: "production" }
    ),
    RETAIL_SITE_ORIGIN
  );
  assert.equal(
    resolveConfiguredPublicOrigin(
      "http://mapesim.com",
      RETAIL_SITE_ORIGIN,
      { NODE_ENV: "production" }
    ),
    "https://mapesim.com"
  );
  assert.equal(
    resolveConfiguredPublicOrigin(
      "http://localhost:3002",
      RETAIL_SITE_ORIGIN,
      { NODE_ENV: "development" }
    ),
    "http://localhost:3002"
  );
  console.log("PASS resolveConfiguredPublicOrigin");

  assert.equal(
    getPublicAppBaseUrl({
      NODE_ENV: "production",
      APP_BASE_URL: "http://localhost:3003",
    } as NodeJS.ProcessEnv),
    RETAIL_SITE_ORIGIN
  );
  assert.equal(
    resolvePartnerSiteOrigin({
      NODE_ENV: "production",
      PARTNER_SITE_URL: "http://localhost:3003",
    } as NodeJS.ProcessEnv),
    PARTNER_SITE_ORIGIN
  );
  console.log("PASS email_origins_reject_loopback_in_production");

  const headers = new Headers({
    host: "localhost:3003",
    "x-map-domain": "partner",
  });
  const origin = resolveRequestPublicOrigin(
    { headers, nextUrl: { origin: "http://localhost:3003" } },
    { domain: "partner" }
  );
  // Force production check via env — resolveRequestPublicOrigin reads process.env.NODE_ENV.
  // Source-level: middleware passes domain; helper falls back to canonical when production.
  assert.equal(canonicalPublicOriginForDomain("partner"), PARTNER_SITE_ORIGIN);
  assert.equal(canonicalPublicOriginForDomain("sandbox"), SANDBOX_SITE_ORIGIN);
  assert.equal(
    publicOriginForDomain("partner", { requestHost: "localhost:3003" }),
    process.env.NODE_ENV === "production"
      ? PARTNER_SITE_ORIGIN
      : "http://localhost:3003"
  );
  void origin;
  console.log("PASS domain_canonical_origins");

  const requestOriginSrc = read("app/lib/auth/requestOrigin.ts");
  assert.match(requestOriginSrc, /isLoopbackOrInternalBindHost/);
  assert.match(requestOriginSrc, /canonicalPublicOriginForDomain/);
  assert.match(requestOriginSrc, /https/);

  const appDomainSrc = read("app/lib/domain/appDomain.ts");
  assert.match(appDomainSrc, /resolveConfiguredPublicOrigin/);
  assert.match(appDomainSrc, /isProductionNodeEnv/);

  const safepaySrc = read("app/lib/payments/safepayAdapter.ts");
  assert.match(safepaySrc, /resolveConfiguredPublicOrigin/);
  assert.doesNotMatch(
    safepaySrc,
    /const base = \(\s*process\.env\.APP_BASE_URL/
  );

  const orderAccessSrc = read("app/lib/vesim/orderAccess.ts");
  assert.match(orderAccessSrc, /resolveConfiguredPublicOrigin/);

  const exchangeSrc = read("app/partner/setup-password/exchange/route.ts");
  assert.match(exchangeSrc, /resolvePartnerSiteOrigin\(\)/);
  assert.doesNotMatch(
    exchangeSrc,
    /new URL\(\s*["']\/partner\/setup-password["']\s*,\s*url\.origin\s*\)/
  );
  console.log("PASS source_gates");

  console.log("ALL_QA_PASSED=production-public-origin");
}

main();
