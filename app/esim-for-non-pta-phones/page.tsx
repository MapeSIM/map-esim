import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Smartphone, Wifi } from "lucide-react";
import PlansListing from "@/app/components/plans/PlansListing";
import Breadcrumbs from "@/app/components/seo/Breadcrumbs";
import JsonLd from "@/app/components/seo/JsonLd";
import { FaqAccordion } from "@/app/components/faq/FaqAccordion";
import { BRAND_NAME } from "@/app/lib/brand";
import { absoluteCanonical } from "@/app/lib/seo/canonical";
import { loadLandingDestinationPlans } from "@/app/lib/seo/landingDestinationPlans";
import { publicPageShareMeta } from "@/app/lib/seo/socialShareMeta";
import {
  breadcrumbList,
  faqPage,
  SITE_ORG_ID,
  SITE_WEBSITE_ID,
} from "@/app/lib/seo/siteGraph";

export const revalidate = 3600;

const ROUTE = "/esim-for-non-pta-phones";
const title =
  "eSIM for Non-PTA Phones in Pakistan — Instant Data Plans | MAP eSIM";
const description =
  "Buy a data-only travel eSIM for Non-PTA iPhone and Android phones in Pakistan. Keep your physical SIM or use Wi-Fi, install by QR, and get instant mobile data abroad — no PTA approval required for data.";
const canonical = absoluteCanonical(ROUTE);

export const metadata: Metadata = {
  title: { absolute: title },
  description,
  alternates: { canonical },
  ...publicPageShareMeta({ title, description, url: canonical }),
  robots: { index: true, follow: true },
};

const steps = [
  {
    title: "Confirm eSIM support",
    body: "Non-PTA iPhone 14/15/16/17 series, many Samsung Galaxy, Google Pixel, and other unlocked Android phones support eSIM. Check Device Compatibility if unsure.",
  },
  {
    title: "Choose a Pakistan or travel plan",
    body: "Pick a Pakistan visitor plan below, or browse other destinations when you travel. Checkout verifies the live offer before payment.",
  },
  {
    title: "Install over Wi-Fi",
    body: "Scan the QR from My eSIMs or email. Your Non-PTA physical SIM can stay in the phone — the eSIM is a separate data line.",
  },
  {
    title: "Enable data when you need it",
    body: "Turn on the eSIM line and data roaming if required. Use the travel eSIM for mobile data while keeping calls/SMS on your existing line when dual-SIM allows it.",
  },
] as const;

const faqs = [
  {
    question: "Do Non-PTA phones work with MAP eSIM?",
    answer:
      "Yes when the device supports eSIM and is carrier-unlocked. Unlocked Non-PTA iPhones (including 14/15/16/17 series) and many Samsung/Pixel models work for data abroad. PTA approval is about local Pakistani cellular registration — a data-only travel eSIM does not replace that process for local voice numbers.",
  },
  {
    question: "Will the eSIM replace my physical Non-PTA SIM?",
    answer:
      "No. MAP eSIM plans are digital data profiles. On dual-SIM devices you can keep the physical SIM installed and use the eSIM for mobile data (or use Wi-Fi for install, then enable the eSIM line when you travel).",
  },
  {
    question: "Which phones are commonly used with Non-PTA eSIM in Pakistan?",
    answer:
      "Popular choices include unlocked iPhone 14, 15, 16, and 17 series, recent Samsung Galaxy models with eSIM, and Google Pixel devices. Always confirm Add eSIM / eSIM support in Settings or our Device Compatibility checker.",
  },
  {
    question: "Can I install before I leave Pakistan?",
    answer:
      "Yes. Install over Wi-Fi at home, keep the line ready, then enable mobile data and roaming at your destination when the plan requires it.",
  },
  {
    question: "Where do I buy Pakistan eSIM plans?",
    answer:
      "Use the live plans on this page or open the full Pakistan destination page for every package option, filters, and related regional plans.",
  },
] as const;

export default async function EsimForNonPtaPhonesPage() {
  const { destination, offers, error } =
    await loadLandingDestinationPlans("pakistan");

  const structuredData = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebPage",
        "@id": `${canonical}#webpage`,
        url: canonical,
        name: title,
        description,
        isPartOf: { "@id": SITE_WEBSITE_ID },
        publisher: { "@id": SITE_ORG_ID },
      },
      faqPage([...faqs]),
      breadcrumbList([
        { name: "Home", path: "/" },
        { name: "eSIM for Non-PTA Phones", path: ROUTE },
      ]),
    ],
  };

  return (
    <main className="min-h-screen overflow-x-hidden bg-[var(--page-bg)] text-[var(--heading)]">
      <JsonLd data={structuredData} />

      <section className="border-b border-[var(--border)] bg-[radial-gradient(ellipse_at_top_left,var(--hero-glow)_0%,_transparent_45%),linear-gradient(180deg,var(--page-bg-soft)_0%,var(--page-bg)_100%)]">
        <div className="mx-auto max-w-[1200px] px-4 py-10 sm:px-6 sm:py-14">
          <Breadcrumbs
            items={[
              { label: "Home", href: "/" },
              { label: "eSIM for Non-PTA Phones" },
            ]}
          />
          <p className="mt-6 text-xs font-semibold uppercase tracking-[0.18em] text-[var(--accent-strong)]">
            Pakistan · Non-PTA devices
          </p>
          <h1 className="mt-3 max-w-3xl text-3xl font-bold tracking-tight sm:text-4xl">
            eSIM for Non-PTA phones in Pakistan
          </h1>
          <p className="mt-4 max-w-2xl text-sm leading-relaxed text-[var(--text-muted)] sm:text-base">
            Data-only travel eSIM for unlocked Non-PTA iPhone and Android
            devices. Keep your physical SIM in the phone, install by QR over
            Wi-Fi, and get instant mobile data when you travel — without waiting
            on a local SIM shop.
          </p>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
            <Link
              href="/countries/pakistan"
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[var(--accent-strong)] px-5 text-sm font-bold text-[var(--accent-ink)] transition hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-strong)]/60"
            >
              Browse Pakistan plans
              <ArrowRight className="h-4 w-4 shrink-0" aria-hidden />
            </Link>
            <Link
              href="/device-compatibility"
              className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-5 text-sm font-semibold text-[var(--heading)] transition hover:border-[var(--border-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-strong)]/60"
            >
              Check device compatibility
            </Link>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-[1200px] px-4 py-10 sm:px-6 sm:py-12">
        <div className="grid gap-4 sm:grid-cols-3">
          {[
            {
              icon: Smartphone,
              title: "Works with Non-PTA eSIM phones",
              body: "Unlocked iPhone 14–17 series, many Samsung and Pixel models — confirm eSIM in Settings.",
            },
            {
              icon: Wifi,
              title: "Install on Wi-Fi first",
              body: "Scan the QR at home. Your physical Non-PTA SIM can stay inserted while the eSIM is a separate data line.",
            },
            {
              icon: CheckCircle2,
              title: "Data-only travel profile",
              body: `${BRAND_NAME} delivers digital data plans. It does not replace PTA voice registration for local Pakistani numbers.`,
            },
          ].map((item) => (
            <div
              key={item.title}
              className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5"
            >
              <item.icon
                className="h-5 w-5 text-[var(--accent-strong)]"
                aria-hidden
              />
              <h2 className="mt-3 text-base font-bold tracking-tight">
                {item.title}
              </h2>
              <p className="mt-2 text-sm text-[var(--text-muted)]">{item.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="border-y border-[var(--border)] bg-[var(--page-bg-soft)]/40">
        <div className="mx-auto max-w-[1200px] px-4 py-10 sm:px-6 sm:py-12">
          <h2 className="text-2xl font-bold tracking-tight">
            How to activate on a Non-PTA phone
          </h2>
          <ol className="mt-6 grid gap-4 sm:grid-cols-2">
            {steps.map((step, index) => (
              <li
                key={step.title}
                className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5"
              >
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--accent-strong)]">
                  Step {index + 1}
                </p>
                <h3 className="mt-2 text-base font-bold">{step.title}</h3>
                <p className="mt-2 text-sm text-[var(--text-muted)]">{step.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="mx-auto max-w-[1200px] px-4 py-10 sm:px-6 sm:py-12">
        <h2 className="text-2xl font-bold tracking-tight">
          Live Pakistan eSIM plans
        </h2>
        <p className="mt-2 max-w-2xl text-sm text-[var(--text-muted)]">
          Same retail offers as the Pakistan destination page. Prices display in
          your selected currency; checkout still verifies the live offer.
        </p>
        <div className="mt-8">
          {destination ? (
            <PlansListing
              destination={destination}
              offers={offers}
              loading={false}
              error={error}
            />
          ) : (
            <p className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-6 text-sm text-[var(--text-muted)]">
              {error || "Pakistan plans are temporarily unavailable."}{" "}
              <Link
                href="/countries/pakistan"
                className="font-semibold text-[var(--accent-strong)] underline-offset-2 hover:underline"
              >
                Open Pakistan destination
              </Link>
            </p>
          )}
        </div>
      </section>

      <section className="mx-auto max-w-[1200px] px-4 pb-14 sm:px-6">
        <h2 className="text-2xl font-bold tracking-tight">
          Non-PTA eSIM FAQs
        </h2>
        <div className="mt-6">
          <FaqAccordion items={[...faqs]} />
        </div>
        <p className="mt-8 text-sm text-[var(--text-muted)]">
          Heading to Umrah? See{" "}
          <Link
            href="/esim-for-umrah"
            className="font-semibold text-[var(--accent-strong)] underline-offset-2 hover:underline"
          >
            eSIM for Umrah
          </Link>{" "}
          or browse{" "}
          <Link
            href="/countries/saudi-arabia"
            className="font-semibold text-[var(--accent-strong)] underline-offset-2 hover:underline"
          >
            Saudi Arabia plans
          </Link>
          .
        </p>
      </section>
    </main>
  );
}
