import type { MetadataRoute } from "next";
import { headers } from "next/headers";
import { BRAND_SITE_URL } from "@/app/lib/brand";
import {
  resolveAppDomainFromHost,
  stripPort,
} from "@/app/lib/domain/appDomain";

export default async function robots(): Promise<MetadataRoute.Robots> {
  const headerList = await headers();
  const host = stripPort(
    headerList.get("x-forwarded-host") || headerList.get("host") || ""
  );
  const domain = resolveAppDomainFromHost(host);

  // partneresim.com / mapesim.store — never advertise retail sitemap or allow crawl.
  if (domain === "partner" || domain === "sandbox") {
    return {
      rules: [{ userAgent: "*", disallow: "/" }],
    };
  }

  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/admin",
        "/api/",
        "/account",
        "/checkout",
        "/payment",
        "/success",
        "/signin",
        "/signup",
        "/forgot-password",
        "/reset-password",
        "/verify-email",
        "/verify-reset-code",
        "/oauth-consent",
        "/dashboard",
        // Trailing slash: block /esim/... only — not /esim-for-umrah or /esim-for-non-pta-phones.
        "/esim/",
        "/partner",
        "/partner/setup-password",
        "/partner/setup-password/exchange",
        "/admin-setup-password",
        "/share/",
        "/sandbox",
        "/dev",
      ],
    },
    sitemap: `${BRAND_SITE_URL}/sitemap.xml`,
    host: BRAND_SITE_URL,
  };
}
