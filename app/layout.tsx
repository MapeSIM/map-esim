import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { SpeedInsights } from "@vercel/speed-insights/next";
import "./globals.css";
import NavbarShell from "./components/NavbarShell";
import Footer from "./components/Footer";
import { ShellAuthProvider } from "./components/auth/ShellAuthContext";
import CookieConsentProvider from "./components/cookies/CookieConsentProvider";
import PreferenceStorageSync from "./components/cookies/PreferenceStorageSync";
import { CurrencyProvider } from "./components/currency/CurrencyProvider";
import JsonLd from "./components/seo/JsonLd";
import ThemeProvider from "./components/theme/ThemeProvider";
import DeferredWhatsAppSupportButton from "./components/support/DeferredWhatsAppSupportButton";
import DomainAwareHideChrome from "./components/share/DomainAwareHideChrome";
import NavigationProgressBarHost from "./components/loading/NavigationProgressBarHost";
import { BRAND_NAME, BRAND_SITE_URL, BRAND_TAGLINE } from "@/app/lib/brand";
import {
  DEFAULT_THEME,
  themePreferenceToHtmlClass,
} from "@/app/lib/cookies/preferenceCookies";
import { PWA_THEME_COLOR } from "@/app/lib/pwa/pwaIconResponse";
import {
  organizationNode,
  websiteNode,
} from "@/app/lib/seo/siteGraph";
import { defaultSocialShareImages } from "@/app/lib/seo/socialShareMeta";
import { readAppDomain } from "@/app/lib/domain/readAppDomain";

const { openGraphImages, twitterImages } = defaultSocialShareImages();

const googleSiteVerification =
  (process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION ?? "").trim() ||
  (process.env.GOOGLE_SITE_VERIFICATION ?? "").trim() ||
  undefined;

export const metadata: Metadata = {
  metadataBase: new URL(BRAND_SITE_URL),
  applicationName: BRAND_NAME,
  title: {
    default: BRAND_NAME,
    template: `%s | ${BRAND_NAME}`,
  },
  description: BRAND_TAGLINE,
  ...(googleSiteVerification
    ? { verification: { google: googleSiteVerification } }
    : {}),
  appleWebApp: {
    capable: true,
    title: BRAND_NAME,
    statusBarStyle: "black-translucent",
  },
  formatDetection: {
    telephone: false,
  },
  icons: {
    icon: [{ url: "/icon.svg", type: "image/svg+xml" }],
    apple: [{ url: "/apple-icon", sizes: "180x180", type: "image/png" }],
  },
  // Do not set openGraph.url here — child pages set per-route absolute URLs.
  openGraph: {
    title: BRAND_NAME,
    description: BRAND_TAGLINE,
    siteName: BRAND_NAME,
    type: "website",
    images: openGraphImages,
  },
  twitter: {
    card: "summary_large_image",
    title: BRAND_NAME,
    description: BRAND_TAGLINE,
    images: twitterImages,
  },
  other: {
    "mobile-web-app-capable": "yes",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f4f7fb" },
    { media: "(prefers-color-scheme: dark)", color: PWA_THEME_COLOR },
  ],
  colorScheme: "dark light",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const htmlThemeClass = themePreferenceToHtmlClass(DEFAULT_THEME);
  const domain = await readAppDomain();
  // partneresim.com + mapesim.store: never mount retail chrome (nav/footer/WhatsApp).
  const portalHost = domain === "partner" || domain === "sandbox";

  const siteGraph = {
    "@context": "https://schema.org",
    "@graph": [organizationNode(), websiteNode()],
  };

  return (
    <html lang="en" className={htmlThemeClass} suppressHydrationWarning>
      <body>
        <CookieConsentProvider
          initialConsent={null}
          initialPreferencesAllowed={false}
        >
          <ThemeProvider>
            <PreferenceStorageSync />
            <NavigationProgressBarHost />
            <Suspense fallback={null}>
              <CurrencyProvider>
                <ShellAuthProvider>
                  {portalHost ? null : (
                    <DomainAwareHideChrome>
                      <JsonLd data={siteGraph} />
                      <NavbarShell />
                    </DomainAwareHideChrome>
                  )}
                  {children}
                  {portalHost ? null : (
                    <DomainAwareHideChrome>
                      <Footer />
                      <DeferredWhatsAppSupportButton />
                    </DomainAwareHideChrome>
                  )}
                </ShellAuthProvider>
              </CurrencyProvider>
            </Suspense>
          </ThemeProvider>
        </CookieConsentProvider>
        <SpeedInsights />
      </body>
    </html>
  );
}