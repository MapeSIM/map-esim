/**
 * Offline QA: sub-territory country hints + unavailable offer denylist.
 * Does not call VeSIM, mutate DB, or place orders.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { sanitizeDestinationCodeHint } from "../app/lib/vesim/destinations";
import { normalizeCustomerBuyCountryHint } from "../app/lib/plans/customerBuyCountryHint";
import { normalizePackageShareCountry } from "../app/lib/support/packageShareLink";
import {
  UNAVAILABLE_CATALOG_OFFER_IDS,
  filterUnavailableCatalogOffers,
  isUnavailableCatalogOfferId,
} from "../app/lib/vesim/unavailableCatalogOffers";

const root = join(__dirname, "..");

function read(rel: string): string {
  return readFileSync(join(root, rel), "utf8");
}

function main() {
  console.log("1) Sub-territory / provider destination codes sanitize");
  assert.equal(sanitizeDestinationCodeHint("BQ-SA"), "BQ-SA");
  assert.equal(sanitizeDestinationCodeHint("bq-se"), "BQ-SE");
  assert.equal(sanitizeDestinationCodeHint("GP-MG"), "GP-MG");
  assert.equal(sanitizeDestinationCodeHint("CY-NC"), "CY-NC");
  assert.equal(sanitizeDestinationCodeHint("PT-AZ"), "PT-AZ");
  assert.equal(sanitizeDestinationCodeHint("PT-MA"), "PT-MA");
  assert.equal(sanitizeDestinationCodeHint("USPR"), "USPR");
  assert.equal(sanitizeDestinationCodeHint("uspr"), "USPR");
  assert.equal(sanitizeDestinationCodeHint("GB-SCT"), "GB-SCT");
  assert.equal(sanitizeDestinationCodeHint("ES-XCI"), "ES-XCI");
  assert.equal(sanitizeDestinationCodeHint("global"), "global");
  assert.equal(sanitizeDestinationCodeHint("region-asia"), "region-asia");
  assert.equal(sanitizeDestinationCodeHint("PK"), "PK");
  assert.equal(sanitizeDestinationCodeHint("pk"), "PK");
  assert.equal(sanitizeDestinationCodeHint("not a code"), null);
  assert.equal(sanitizeDestinationCodeHint("IN"), "IN");
  // Offer-id fragments must not be treated as destination codes here.
  assert.equal(sanitizeDestinationCodeHint("discover-in-3days-300mb"), null);
  assert.equal(normalizeCustomerBuyCountryHint("BQ-SA"), "BQ-SA");
  assert.equal(normalizePackageShareCountry("USPR"), "USPR");
  console.log("   ok");

  console.log("2) Unavailable denylist size + filter");
  assert.equal(UNAVAILABLE_CATALOG_OFFER_IDS.length, 93);
  assert.equal(isUnavailableCatalogOfferId("scenery-in-7days-1gb"), true);
  assert.equal(isUnavailableCatalogOfferId("SCENERY-IN-7DAYS-1GB"), true);
  assert.equal(isUnavailableCatalogOfferId("discover-in-3days-300mb"), false);
  assert.equal(isUnavailableCatalogOfferId("discover-in-1gb-5days-px"), false);
  const kept = filterUnavailableCatalogOffers([
    { id: "scenery-in-7days-1gb" },
    { offerId: "discover-in-3days-300mb" },
    { id: "mansetel-in-7days-1gb" },
  ]);
  assert.equal(kept.length, 1);
  assert.equal(kept[0]?.offerId, "discover-in-3days-300mb");
  console.log("   ok");

  console.log("3) Wiring — sanitize + filter on browse/verify paths");
  const server = read("app/lib/vesim/server.ts");
  const offers = read("app/lib/vesim/offers.ts");
  assert.match(server, /sanitizeDestinationCodeHint/);
  assert.match(server, /filterUnavailableCatalogOffers/);
  assert.match(server, /isUnavailableCatalogOfferId/);
  assert.match(server, /public-offers-country-browse-v6-unavailable-filter/);
  assert.match(offers, /filterUnavailableCatalogOffers/);
  assert.match(
    read("app/lib/esim/adminPackageAssignmentRead.ts"),
    /filterUnavailableCatalogOffers/
  );
  assert.match(
    read("app/lib/partner/partnerCatalogRead.ts"),
    /filterUnavailableCatalogOffers/
  );
  assert.match(
    read("app/lib/partnerApi/partnerApiCatalog.ts"),
    /filterUnavailableCatalogOffers/
  );
  assert.doesNotMatch(server, /PAYMENT_GATEWAY|SIMPAISA_WEBHOOK|SMTP_/);
  console.log("   ok");

  console.log("PASS qa-unavailable-catalog-offers");
}

main();
