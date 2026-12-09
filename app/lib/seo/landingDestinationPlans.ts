/**
 * Shared SSR offer loader for high-intent retail landing pages.
 * Reuses public destination catalog + country offer fetchers (same as /countries/[id]).
 */
import "server-only";

import { countries as staticCountries } from "@/app/data/countries";
import {
  findDestinationBySlug,
  retailMinFromProviderStartingPrice,
  slugifyDestination,
  toPublicPlanDestination,
  withLowestOfferRetailMinPrice,
  type VesimDestination,
} from "@/app/lib/vesim/destinations";
import { toPublicVesimOffers, type VesimOffer } from "@/app/lib/vesim/offers";
import {
  fetchCachedPublicOffersForCountry as fetchPublicOffersForCountry,
  fetchPublicDestinationCatalog,
} from "@/app/lib/vesim/server";

function staticToDestination(id: string): VesimDestination | undefined {
  const match = staticCountries.find(
    (item) =>
      item.id.toLowerCase() === id.toLowerCase() ||
      item.code.toLowerCase() === id.toLowerCase() ||
      slugifyDestination(item.name) === slugifyDestination(id)
  );
  if (!match) return undefined;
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

export type LandingDestinationPlans = {
  destination: VesimDestination | null;
  offers: VesimOffer[];
  error: string;
};

/**
 * Load destination + public retail offers for a country slug (e.g. pakistan, saudi-arabia).
 */
export async function loadLandingDestinationPlans(
  slug: string
): Promise<LandingDestinationPlans> {
  const id = (slug ?? "").trim();
  if (!id) {
    return {
      destination: null,
      offers: [],
      error: "Destination is unavailable.",
    };
  }

  const fallback = staticToDestination(id);
  let destinations: VesimDestination[] = [];
  try {
    destinations = await fetchPublicDestinationCatalog();
  } catch {
    destinations = [];
  }

  const matched =
    findDestinationBySlug(destinations, id) || fallback || null;
  if (!matched) {
    return {
      destination: null,
      offers: [],
      error: "Plans are temporarily unavailable for this destination.",
    };
  }

  let offers: VesimOffer[] = [];
  let error = "";
  try {
    const raw = await fetchPublicOffersForCountry(matched.code.trim());
    offers = toPublicVesimOffers(raw);
  } catch {
    error =
      "Plans are temporarily unavailable for this destination. Please try again shortly.";
  }

  const destination = toPublicPlanDestination(
    withLowestOfferRetailMinPrice(
      { ...matched, offerCount: offers.length },
      offers
    )
  );

  return { destination, offers, error };
}
