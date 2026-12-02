/**
 * Confirmed browse/checkout failures (live VeSIM verify 404).
 * Filtered from active customer / partner / sandbox / admin catalog listings.
 * Does not delete historical orders, wallets, or purchases.
 * Offline-QA safe — no Prisma / network.
 */

/** Exact offer IDs that fail live checkout verification while still in browse. */
export const UNAVAILABLE_CATALOG_OFFER_IDS = [
  // BQ-SA
  "scenery-in-7days-1gb",
  "scenery-in-15days-2gb",
  "scenery-in-30days-3gb",
  "scenery-in-30days-5gb",
  // BQ-SE
  "statia-in-7days-1gb",
  "statia-in-15days-2gb",
  "statia-in-30days-3gb",
  "statia-in-30days-5gb",
  "statia-in-30days-10gb",
  // GP-MG
  "mawig-in-7days-1gb",
  "mawig-in-15days-2gb",
  "mawig-in-30days-3gb",
  "mawig-in-30days-5gb",
  "mawig-3days-unlimited",
  "mawig-in-30days-10gb",
  "mawig-5days-unlimited",
  "mawig-in-30days-20gb",
  "mawig-7days-unlimited",
  "mawig-10days-unlimited",
  "mawig-15days-unlimited",
  "mawig-30days-unlimited",
  // CY-NC
  "adanet-7days-1gb",
  "adanet-15days-2gb",
  "adanet-30days-3gb",
  "adanet-30days-5gb",
  "adanet-3days-unlimited",
  "adanet-30days-10gb",
  "adanet-5days-unlimited",
  "adanet-7days-unlimited",
  "adanet-30days-20gb",
  "adanet-10days-unlimited",
  "adanet-15days-unlimited",
  "adanet-30days-unlimited",
  // PT-AZ
  "pico-in-7days-1gb",
  "pico-in-15days-2gb",
  "pico-in-30days-3gb",
  "pico-in-30days-5gb",
  "pico-in-3days-unlimited",
  "pico-in-30days-10gb",
  "pico-in-5days-unlimited",
  "pico-in-30days-20gb",
  "pico-in-7days-unlimited",
  "pico-in-10days-unlimited",
  "pico-in-15days-unlimited",
  "pico-in-30days-unlimited",
  // PT-MA
  "porto-in-7days-1gb",
  "porto-in-15days-2gb",
  "porto-in-30days-3gb",
  "porto-in-30days-5gb",
  "porto-in-3days-unlimited",
  "porto-in-30days-10gb",
  "porto-in-5days-unlimited",
  "porto-in-30days-20gb",
  "porto-in-7days-unlimited",
  "porto-in-10days-unlimited",
  "porto-in-15days-unlimited",
  "porto-in-30days-unlimited",
  // USPR
  "boricua-in-mobile-7days-1gb",
  "boricua-in-in-mobile-15days-2gb",
  "boricua-in-mobile-30days-3gb",
  "boricua-in-mobile-30days-5gb",
  "boricua-in-mobile-3days-unlimited",
  "boricua-mobile-30days-10gb",
  "boricua-in-mobile-5days-unlimited",
  "boricua-in-mobile-30days-20gb",
  "boricua-in-mobile-7days-unlimited",
  "boricua-in-mobile-10days-unlimited",
  "boricua-in-mobile-15days-unlimited",
  "boricua-in-mobile-30days-unlimited",
  // GB-SCT
  "scotland-in-7days-1gb",
  "scotland-in-15days-2gb",
  "scotland-in-30days-3gb",
  "scotland-in-30days-5gb",
  "nessietel-3days-unlimited",
  "scotland-in-30days-10gb",
  "nessietel-5days-unlimited",
  "scotland-in-30days-20gb",
  "nessietel-7days-unlimited",
  "nessietel-10days-unlimited",
  "nessietel-15days-unlimited",
  "nessietel-30days-unlimited",
  // ES-XCI
  "mansetel-in-7days-1gb",
  "mansetel-in-15days-2gb",
  "mansetel-in-30days-3gb",
  "mansetel-in-30days-5gb",
  "mansetel-in-3days-unlimited",
  "mansetel-in-30days-10gb",
  "mansetel-in-5days-unlimited",
  "mansetel-in-30days-20gb",
  "mansetel-in-7days-unlimited",
  "mansetel-in-10days-unlimited",
  "mansetel-in-15days-unlimited",
  "mansetel-in-30days-unlimited",
] as const;

const UNAVAILABLE_OFFER_ID_SET = new Set(
  UNAVAILABLE_CATALOG_OFFER_IDS.map((id) => id.trim().toUpperCase())
);

export function isUnavailableCatalogOfferId(
  offerId: string | null | undefined
): boolean {
  const id = String(offerId ?? "").trim().toUpperCase();
  if (!id) return false;
  return UNAVAILABLE_OFFER_ID_SET.has(id);
}

function offerIdentity(offer: {
  id?: string | null;
  offerId?: string | null;
  code?: string | null;
}): string {
  return String(offer.offerId || offer.id || offer.code || "")
    .trim()
    .toUpperCase();
}

/** Drop confirmed-unavailable offers from active browse/checkout listings. */
export function filterUnavailableCatalogOffers<
  T extends { id?: string | null; offerId?: string | null; code?: string | null },
>(offers: readonly T[]): T[] {
  return offers.filter((offer) => !isUnavailableCatalogOfferId(offerIdentity(offer)));
}
