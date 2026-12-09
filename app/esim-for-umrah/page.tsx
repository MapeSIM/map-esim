import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, CheckCircle2, MapPinned, QrCode } from "lucide-react";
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

const ROUTE = "/esim-for-umrah";
const title =
  "Best eSIM for Umrah from Pakistan — Instant Saudi Arabia Data | MAP eSIM";
const description =
  "Buy the best travel eSIM for Umrah and Hajj from Pakistan. Instant Saudi Arabia data plans for Makkah and Madinah — install by QR before departure and stay connected in the Haram.";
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
    title: "Choose a Saudi Arabia plan",
    body: "Select fixed data or Unlimited options below for your Umrah or Hajj stay. Compare validity before you pay.",
  },
  {
    title: "Checkout from Pakistan",
    body: "Complete purchase on mapesim.com. Your QR and install details arrive in My eSIMs and email when delivery succeeds.",
  },
  {
    title: "Install before your flight",
    body: "Scan the QR over Wi-Fi at home in Pakistan. Do not wait until you land — airport Wi-Fi can be unreliable.",
  },
  {
    title: "Enable data in Makkah or Madinah",
    body: "Turn on the eSIM line and data roaming when you arrive so navigation, WhatsApp, and maps work in the Haram areas.",
  },
] as const;

const faqs = [
  {
    question: "Is MAP eSIM suitable for Umrah from Pakistan?",
    answer:
      "Yes. Pilgrims from Pakistan use Saudi Arabia travel eSIM plans for data in Makkah, Madinah, and Jeddah. Install before departure so you are online on arrival.",
  },
  {
    question: "Will I get coverage in Makkah and Madinah?",
    answer: `${BRAND_NAME} Saudi Arabia plans connect through partner networks such as STC and Mobily for strong coverage in Haram areas and major cities.`,
  },
  {
    question: "When should I activate the eSIM?",
    answer:
      "Install the profile over Wi-Fi in Pakistan before travel. Enable mobile data and roaming after you land in Saudi Arabia if your plan requires it.",
  },
  {
    question: "Can I use a Non-PTA phone for Umrah eSIM?",
    answer:
      "Yes if the phone supports eSIM and is unlocked. See our Non-PTA phones guide for iPhone and Android tips, then return here for Saudi Arabia plans.",
  },
  {
    question: "Are Unlimited data plans available for Umrah?",
    answer:
      "When listed on the Saudi Arabia offer catalog, Unlimited packages appear below alongside fixed-data options. Always check the plan card for Fair Use details.",
  },
] as const;

export default async function EsimForUmrahPage() {
  const { destination, offers, error } =
    await loadLandingDestinationPlans("saudi-arabia");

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
        { name: "eSIM for Umrah", path: ROUTE },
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
              { label: "eSIM for Umrah" },
            ]}
          />
          <p className="mt-6 text-xs font-semibold uppercase tracking-[0.18em] text-[var(--accent-strong)]">
            Umrah · Hajj · Saudi Arabia
          </p>
          <h1 className="mt-3 max-w-3xl text-3xl font-bold tracking-tight sm:text-4xl">
            Best eSIM for Umrah from Pakistan
          </h1>
          <p className="mt-4 max-w-2xl text-sm leading-relaxed text-[var(--text-muted)] sm:text-base">
            Instant Saudi Arabia data for Makkah and Madinah. Buy before you
            leave Pakistan, install by QR at home, and stay connected for maps,
            WhatsApp, and family calls during your pilgrimage.
          </p>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
            <Link
              href="/countries/saudi-arabia"
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[var(--accent-strong)] px-5 text-sm font-bold text-[var(--accent-ink)] transition hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-strong)]/60"
            >
              All Saudi Arabia plans
              <ArrowRight className="h-4 w-4 shrink-0" aria-hidden />
            </Link>
            <Link
              href="/esim-for-non-pta-phones"
              className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-5 text-sm font-semibold text-[var(--heading)] transition hover:border-[var(--border-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-strong)]/60"
            >
              Non-PTA phone guide
            </Link>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-[1200px] px-4 py-10 sm:px-6 sm:py-12">
        <div className="grid gap-4 sm:grid-cols-3">
          {[
            {
              icon: MapPinned,
              title: "Built for Haram travel",
              body: "Stay online in Makkah, Madinah, and Jeddah with partner networks trusted by pilgrims.",
            },
            {
              icon: QrCode,
              title: "Install before departure",
              body: "Scan your QR in Pakistan over Wi-Fi so you are ready the moment you land in Saudi Arabia.",
            },
            {
              icon: CheckCircle2,
              title: "Fixed or Unlimited data",
              body: "Choose the package that matches your Umrah or Hajj length — details are verified at checkout.",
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
            Activate before you leave Pakistan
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
          Live Saudi Arabia eSIM plans
        </h2>
        <p className="mt-2 max-w-2xl text-sm text-[var(--text-muted)]">
          Same retail Saudi Arabia offers as the destination catalog — ideal for
          Umrah and Hajj travelers from Pakistan.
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
              {error || "Saudi Arabia plans are temporarily unavailable."}{" "}
              <Link
                href="/countries/saudi-arabia"
                className="font-semibold text-[var(--accent-strong)] underline-offset-2 hover:underline"
              >
                Open Saudi Arabia destination
              </Link>
            </p>
          )}
        </div>
      </section>

      <section className="mx-auto max-w-[1200px] px-4 pb-14 sm:px-6">
        <h2 className="text-2xl font-bold tracking-tight">Umrah eSIM FAQs</h2>
        <div className="mt-6">
          <FaqAccordion items={[...faqs]} />
        </div>
      </section>
    </main>
  );
}
