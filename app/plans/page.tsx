import PlansDiscovery from "@/app/components/plans/PlansDiscovery";
import JsonLd from "@/app/components/seo/JsonLd";
import { countries as staticCountries } from "@/app/data/countries";
import { BRAND_SITE_URL } from "@/app/lib/brand";
import {
  selectPlansDiscoveryDestinations,
  selectPlansDiscoverySelectorOptions,
  selectPlansPriorityDestinations,
} from "@/app/lib/plans/plansDiscovery";
import {
  retailMinFromProviderStartingPrice,
  slugifyDestination,
  type VesimDestination,
} from "@/app/lib/vesim/destinations";
import { fetchPublicDestinationCatalog } from "@/app/lib/vesim/server";

/** Align with public destination catalog cache. */
export const revalidate = 300;

function staticFallbackDestinations(): VesimDestination[] {
  return staticCountries.map((item) => {
    // startingPrice is a raw/provider snapshot — convert to MAP retail once.
    const retail = retailMinFromProviderStartingPrice(item.startingPrice);
    return {
      code: item.code,
      name: item.name,
      flag: item.flag,
      regions: item.region ? [item.region] : [],
      offerCount: item.plans,
      minPriceFormatted: retail.minPriceFormatted,
      minPrice: retail.minPrice,
      isPopular: item.region === "Popular",
      isRegional: false,
      isGlobal: false,
      searchAliases: [item.id, item.code, item.name],
      slug: item.id || slugifyDestination(item.name),
      kind: "country" as const,
    };
  });
}

async function loadCatalog(): Promise<VesimDestination[]> {
  try {
    const destinations = await fetchPublicDestinationCatalog();
    if (destinations.length > 0) return destinations;
  } catch {
    // Fail soft — destination selection UI still works with static links.
  }
  return staticFallbackDestinations();
}

export default async function PlansPage() {
  const destinations = await loadCatalog();
  const priorityDestinations = selectPlansPriorityDestinations(destinations);
  const priorityCodes = new Set(
    priorityDestinations.map((item) => item.code.trim().toUpperCase())
  );
  const featured = selectPlansDiscoveryDestinations(destinations, {
    excludeCodes: priorityCodes,
  });
  const selectorOptions = selectPlansDiscoverySelectorOptions(destinations);

  const jsonLdData = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: "MAP eSIM Plans",
    description:
      "Browse MAP eSIM travel data plans by country, region, and global coverage.",
    url: `${BRAND_SITE_URL}/plans`,
    itemListElement: destinations.slice(0, 100).map((dest, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: dest.name,
      url: `${BRAND_SITE_URL}/countries/${dest.slug}`,
    })),
  };

  return (
    <>
      <JsonLd data={jsonLdData} />
      <PlansDiscovery
        featured={featured}
        selectorOptions={selectorOptions}
        priorityDestinations={priorityDestinations}
      />
    </>
  );
}
