import { Suspense } from "react";
import { CountrySeoContent } from "@/app/components/countries/CountrySeoContent";
import DestinationPlansSkeleton from "@/app/components/plans/DestinationPlansSkeleton";
import PlansListing from "@/app/components/plans/PlansListing";
import JsonLd from "@/app/components/seo/JsonLd";
import { countries as staticCountries } from "@/app/data/countries";
import { toPublicVesimOffers, type VesimOffer } from "@/app/lib/vesim/offers";
import type { VesimDestination } from "@/app/lib/vesim/destinations";
import {
  destinationPath,
  destinationRouteId,
  findDestinationBySlug,
  findRelatedRegionalDestination,
  retailMinFromProviderStartingPrice,
  slugifyDestination,
  toPublicPlanDestination,
  withLowestOfferRetailMinPrice,
} from "@/app/lib/vesim/destinations";
import {
  fetchPublicDestinationCatalog,
  // Cached browse loader (alias name keeps offline QA path checks stable).
  fetchCachedPublicOffersForCountry as fetchPublicOffersForCountry,
} from "@/app/lib/vesim/server";
import { notFound, permanentRedirect } from "next/navigation";
import { STATIC_POPULAR_DESTINATION_SLUGS } from "@/app/lib/home/homeConversionSections";

/** Align with public destination catalog cache; keep crawlers on fresh plan HTML. */
export const revalidate = 3600;
/** Prefer static/ISR shell; offer reads go through Next Data Cache only. */
export const dynamic = "force-static";
/** Allow on-demand ISR for destination slugs not prerendered at build time. */
export const dynamicParams = true;

/** Prerender top popular destinations so first visits avoid cold snapshot refresh. */
export function generateStaticParams() {
  return STATIC_POPULAR_DESTINATION_SLUGS.map((id) => ({ id }));
}

type CountryDetailPageProps = {
  params: Promise<{ id: string }>;
};

function staticToDestination(id: string): VesimDestination | undefined {
  const match = staticCountries.find(
    (item) =>
      item.id.toLowerCase() === id.toLowerCase() ||
      item.code.toLowerCase() === id.toLowerCase() ||
      slugifyDestination(item.name) === slugifyDestination(id)
  );

  if (!match) return undefined;

  // startingPrice is a raw/provider snapshot — convert to MAP retail once.
  const retail = retailMinFromProviderStartingPrice(match.startingPrice);

  return {
    code: match.code,
    name: match.name,
    flag: match.flag,
    regions: match.region ? [match.region] : [],
    offerCount: match.plans,
    minPrice: retail.minPrice,
    minPriceFormatted: retail.minPriceFormatted,
    isPopular: match.region === "Popular",
    isRegional: false,
    isGlobal: false,
    searchAliases: [match.id, match.code, match.name],
    slug: match.id,
    kind: "country",
  };
}

async function loadPublicDestinations(): Promise<VesimDestination[]> {
  try {
    return await fetchPublicDestinationCatalog();
  } catch {
    // Provider/auth failures must not blank the SEO shell.
    return [];
  }
}

async function loadPublicOffers(countryCode: string): Promise<{
  offers: VesimOffer[];
  error: string;
}> {
  try {
    // Data-Cache browse path (ISR): HIT = no I/O; miss/revalidate may block
    // once on lease + VeSIM via refreshMode "blocking" inside unstable_cache.
    // Never uses `after()`. Checkout still uses verifyOfferAuthoritative (live).
    const raw = await fetchPublicOffersForCountry(countryCode);
    return { offers: toPublicVesimOffers(raw), error: "" };
  } catch {
    return {
      offers: [],
      error:
        "Plans are temporarily unavailable for this destination. Please try again shortly.",
    };
  }
}

function sameDestinationCode(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/** Best-effort offer code hint so catalog + offers can load in parallel. */
function earlyOfferCodeHint(
  id: string,
  fallback: VesimDestination | undefined
): string | null {
  if (fallback?.code) return fallback.code.trim();
  const key = id.trim().toLowerCase();
  if (key === "global" || key.startsWith("region-")) return key;
  if (/^[a-z]{2}$/i.test(key)) return key.toUpperCase();
  return null;
}

/**
 * Heavy catalog/offer work — streamed behind Suspense so destination
 * navigations show DestinationPlansSkeleton immediately.
 */
async function CountryPlansContent({ id }: { id: string }) {
  const fallbackDestination = staticToDestination(id);
  const earlyCode = earlyOfferCodeHint(id, fallbackDestination);
  const destinationsPromise = loadPublicDestinations();
  const earlyOffersPromise = earlyCode ? loadPublicOffers(earlyCode) : null;

  const destinations = await destinationsPromise;
  const countryNames: Record<string, string> = {};
  for (const item of destinations) {
    if (item.kind === "country") {
      countryNames[item.code.toUpperCase()] = item.name;
    }
  }

  const matched =
    findDestinationBySlug(destinations, id) || fallbackDestination || null;

  if (!matched) {
    notFound();
  }

  // Permanent redirect ISO/alias URLs to the canonical destination slug.
  const canonicalRouteId = destinationRouteId(matched);
  if (id.toLowerCase() !== canonicalRouteId.toLowerCase()) {
    permanentRedirect(destinationPath(matched));
  }

  const relatedRegional =
    matched.kind === "country"
      ? findRelatedRegionalDestination(matched, destinations) || null
      : null;

  const { offers, error } =
    earlyOffersPromise && sameDestinationCode(matched.code, earlyCode || "")
      ? await earlyOffersPromise
      : await loadPublicOffers(matched.code.trim());

  const destination = toPublicPlanDestination(
    withLowestOfferRetailMinPrice(
      { ...matched, offerCount: offers.length },
      offers
    )
  );
  const publicRelatedRegional = relatedRegional
    ? toPublicPlanDestination(relatedRegional)
    : null;

  // Product & AggregateOffer Schema Markup for Google Rich Results
  const jsonLdData = {
    "@context": "https://schema.org",
    "@type": "Product",
    "name": `${destination.name} eSIM Data Plan`,
    "description": `High-speed mobile data eSIM plans for ${destination.name}. Instant activation with multiple package options starting from ${destination.minPriceFormatted || "low rates"}.`,
    "brand": {
      "@type": "Brand",
      "name": "MAP eSIM"
    },
    "offers": {
      "@type": "AggregateOffer",
      "priceCurrency": "USD",
      "lowPrice": destination.minPrice || 1,
      "highPrice": destination.minPrice ? destination.minPrice * 10 : 100,
      "offerCount": offers.length,
      "url": `https://mapesim.com/countries/${destination.slug}`
    }
  };

  return (
    <>
      <JsonLd data={jsonLdData} />
      <PlansListing
        destination={destination}
        offers={offers}
        loading={false}
        error={error}
        countryNames={countryNames}
        relatedRegional={publicRelatedRegional}
      >
        <CountrySeoContent destination={destination} offers={offers} />
      </PlansListing>
    </>
  );
}

export default async function CountryDetailPage({
  params,
}: CountryDetailPageProps) {
  const { id: rawId } = await params;
  const id = typeof rawId === "string" ? rawId.trim() : "";

  if (!id) {
    notFound();
  }

  return (
    <Suspense fallback={<DestinationPlansSkeleton />}>
      <CountryPlansContent id={id} />
    </Suspense>
  );
}