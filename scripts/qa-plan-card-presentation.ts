/**
 * Offline QA: shared plan-card presentation path must never surface Fair Use /
 * packageInfo / verbose provider prose. Details stay in Plan details.
 * Does not call VeSIM or mutate orders.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  buildCheckoutHref,
  formatValidityCardValue,
} from "../app/lib/plans/plan-utils";
import {
  isConciseOperatorLabel,
  isForbiddenPlanCardText,
  planCardFairUseHint,
  planCardOperatorLabel,
  planCardSecondaryLines,
  planCardSecondaryText,
  planCardVoiceSmsLine,
  planDetailCoverageCountries,
  planDetailDescription,
  planDetailsExtraName,
  planDetailFairUseOrTerms,
  planDetailNetworkNames,
  planDetailNetworkTechnology,
  planDetailNotes,
  planDetailOperatorLabel,
  planDetailPackageInfo,
  UNLIMITED_FUP_FALLBACK,
} from "../app/lib/plans/planOfferPresentation";
import { normalizeOffer, type VesimOffer } from "../app/lib/vesim/offers";

const root = join(__dirname, "..");

const PROD_PK_FUP =
  "1.0 GB • 1 Days - Fair use: after your full-speed data is used, speeds may be reduced to 512 Kbps.";

function read(rel: string): string {
  return readFileSync(join(root, rel), "utf8");
}

function sampleOffer(partial: Partial<VesimOffer>): VesimOffer {
  return {
    id: partial.id || "offer-1",
    name: partial.name || "Sample",
    dataFormatted: partial.dataFormatted || "1 GB",
    durationDays: partial.durationDays ?? 7,
    priceUSD: partial.priceUSD ?? 4.83,
    priceFormatted: partial.priceFormatted || "$4.83",
    ...partial,
  };
}

/** Extract the plan-card <article> from PlanOfferCard. */
function extractCardArticleSource(cardModule: string): string {
  const articleStart = cardModule.indexOf("<article");
  assert.ok(articleStart >= 0, "card <article> missing");
  const articleEnd = cardModule.indexOf("</article>", articleStart);
  assert.ok(articleEnd >= 0, "card </article> missing");
  return cardModule.slice(articleStart, articleEnd + "</article>".length);
}

function cardText(offer: VesimOffer, isRegionalOrGlobal = false): string {
  return planCardSecondaryText(offer, {
    isRegionalOrGlobal,
    formatValidity: formatValidityCardValue,
  });
}

function assertCardSafe(offer: VesimOffer, label: string) {
  const text = cardText(offer);
  // Long legal dumps must never land on the card.
  assert.doesNotMatch(
    text,
    /Fair Usage Policy:|after your full-speed data is used|subject to speed throttling/i,
    `${label}: Fair Use dump leaked onto card`
  );
  assert.doesNotMatch(
    text,
    /^\s*[\d.]+\s*(MB|GB|TB)\s*[•·\-–]/im,
    `${label}: duplicated data/validity leaked onto card`
  );
  for (const line of planCardSecondaryLines(offer, {
    isRegionalOrGlobal: false,
    formatValidity: formatValidityCardValue,
  })) {
    if (line.kind === "operator") {
      assert.equal(isConciseOperatorLabel(line.text), true, label);
    }
    if (line.kind === "fup") {
      assert.ok(line.text.length <= 64, `${label}: FUP hint too long`);
      assert.doesNotMatch(
        line.text,
        /Fair Usage Policy:|after your full-speed data is used/i,
        `${label}: FUP dump in hint`
      );
      continue;
    }
    assert.equal(
      isForbiddenPlanCardText(line.text) &&
        line.kind !== "validity" &&
        line.kind !== "voice",
      false,
      `${label}: forbidden ${line.kind} line: ${line.text}`
    );
  }
}

function main() {
  const listing = [
    read("app/components/plans/PlansListing.tsx"),
    read("app/components/plans/PlansListingClient.tsx"),
    read("app/components/plans/PlansOfferGroups.tsx"),
    read("app/components/plans/PlanOfferCard.tsx"),
    read("app/components/plans/PlansListingChrome.tsx"),
    read("app/components/plans/PlansListingControls.tsx"),
  ].join("\n");
  const modal = read("app/components/plans/PlanDetailsModal.tsx");
  const helpers = read("app/lib/plans/planOfferPresentation.ts");
  const cardSource = extractCardArticleSource(
    read("app/components/plans/PlanOfferCard.tsx")
  );

  console.log("1) Card JSX path has a single secondary-text contract");
  assert.match(listing, /planCardSecondaryLines/);
  assert.match(cardSource, /secondaryLines\.map/);
  assert.match(cardSource, /offer\.dataFormatted/);
  assert.match(cardSource, /price|CurrencyPrice|Price/);
  assert.match(listing, /PlanBuyNowLink|buildCheckoutHref|buildPartnerCheckoutHref/);
  assert.match(cardSource, /Plan Details|Coverage details|detailsControl/);
  assert.match(cardSource, /Buy Now|buyControl/);
  // Old production bug: raw packageInfo || network under validity.
  assert.doesNotMatch(cardSource, /offer\.packageInfo/);
  assert.doesNotMatch(cardSource, /offer\.description/);
  assert.doesNotMatch(cardSource, /offer\.notes/);
  assert.doesNotMatch(cardSource, /offer\.network\b/);
  assert.doesNotMatch(cardSource, /packageInfo\s*\|\|/);
  assert.doesNotMatch(
    cardSource,
    /break-words text-\[var\(--text-soft\)\]/
  );
  assert.doesNotMatch(
    listing,
    /destination\.kind === "country"\s*&&\s*\n\s*\(offer\.packageInfo \|\| offer\.network\)/
  );
  assert.match(listing, /md:min-h-\[220px\]/);
  assert.match(listing, /mt-auto/);
  // Mobile P0: no forced min-height / secondary stretch on small screens.
  assert.doesNotMatch(listing, /group flex h-full min-h-\[220px\]/);
  assert.match(cardSource, /md:min-h-\[220px\]/);
  assert.match(cardSource, /flex flex-col gap-1\.5 text-sm md:flex-1/);
  assert.match(cardSource, /pt-3 md:pt-5/);
  assert.doesNotMatch(listing, /PLAN_CARD_BENEFITS/);
  assert.doesNotMatch(cardSource, /Plan benefits|aria-label="Plan benefits"/);
  assert.doesNotMatch(cardSource, /Digital eSIM|Keep your SIM|QR after purchase/);
  assert.doesNotMatch(
    read("app/lib/plans/planCardConversion.ts"),
    /PLAN_CARD_BENEFITS|Digital eSIM|Keep your SIM|QR after purchase/
  );
  assert.doesNotMatch(cardSource, /PLAN_CARD_RECOMMENDED_LABEL|Recommended/);
  assert.match(listing, /formatValidityCardValue/);
  assert.match(cardSource, /break-words/);
  console.log("   ok");

  console.log("2) Production PK/AF FUP payloads never dump raw prose on cards");
  const pkFup = sampleOffer({
    id: "P8HM06KTX",
    dataFormatted: "1 GB",
    durationDays: 1,
    priceUSD: 5.5,
    network: PROD_PK_FUP,
    packageInfo: PROD_PK_FUP,
    description: PROD_PK_FUP,
    notes: "Pakistan 1GB/Day",
    dailyHighSpeedLabel: "1 GB/day",
    throttleSpeedLabel: "512 Kbps",
    fairUsePolicy:
      "Fair use: after your full-speed data is used, speeds may be reduced to 512 Kbps.",
    networks: ["Jazz"],
    dataSpeeds: ["4G", "3G"],
  });
  // Simulate the exact old buggy card line production still shows.
  const oldBuggyCardLine = pkFup.packageInfo || pkFup.network || "";
  assert.equal(oldBuggyCardLine, PROD_PK_FUP);
  assert.equal(isForbiddenPlanCardText(oldBuggyCardLine), true);

  assert.equal(planCardOperatorLabel(pkFup), "Jazz");
  assertCardSafe(pkFup, "PK P8HM06KTX");
  assert.equal(
    planCardFairUseHint(pkFup),
    "1 GB/day high-speed · then 512 Kbps"
  );
  assert.equal(
    cardText(pkFup),
    "1 day\nJazz\n1 GB/day high-speed · then 512 Kbps"
  );
  assert.ok(planDetailFairUseOrTerms(pkFup)?.includes("Fair use"));

  const pkFup2 = sampleOffer({
    id: "PDU88A0E8",
    dataFormatted: "2 GB",
    durationDays: 1,
    network: PROD_PK_FUP.replace("1.0 GB", "2.0 GB"),
    packageInfo: PROD_PK_FUP.replace("1.0 GB", "2.0 GB"),
    description: PROD_PK_FUP.replace("1.0 GB", "2.0 GB"),
    notes: "Pakistan 2GB/Day",
    networks: ["Jazz"],
    dataSpeeds: ["4G", "3G"],
  });
  assertCardSafe(pkFup2, "PK PDU88A0E8");
  assert.equal(planCardOperatorLabel(pkFup2), "Jazz");
  assert.match(String(planCardFairUseHint(pkFup2)), /2 GB\/day/i);

  const pkDup = sampleOffer({
    id: "P96CDAE48",
    dataFormatted: "102 MB",
    durationDays: 7,
    packageInfo: "102 MB • 7 Days",
    network: "102 MB • 7 Days",
    description: "102 MB • 7 Days",
    notes: "Pakistan 100MB 7Days",
    networks: ["Jazz"],
    dataSpeeds: ["4G", "3G"],
  });
  assertCardSafe(pkDup, "PK P96CDAE48");
  assert.equal(cardText(pkDup), "7 days\nJazz");
  assert.doesNotMatch(cardText(pkDup), /102 MB/);

  const afFup = sampleOffer({
    id: "PDIRBQAQE",
    name: "Afghanistan 1GB/Day",
    dataFormatted: "1 GB",
    durationDays: 1,
    priceUSD: 4.83,
    network: PROD_PK_FUP,
    packageInfo: PROD_PK_FUP,
    description: PROD_PK_FUP,
    notes: "Afghanistan 1GB/Day",
    networks: ["Roshan"],
    dataSpeeds: ["3G"],
  });
  assertCardSafe(afFup, "AF PDIRBQAQE");
  assert.match(cardText(afFup), /^1 day\nRoshan\n/i);
  assert.equal(planDetailOperatorLabel(afFup), "Roshan");
  assert.equal(planDetailNetworkTechnology(afFup), "3G");
  assert.ok(planDetailFairUseOrTerms(afFup)?.includes("Fair use"));
  assert.equal(planDetailDescription(afFup), null);
  assert.equal(planDetailNotes(afFup), "Afghanistan 1GB/Day");

  // No networks[] and polluted network → validity + concise FUP hint only.
  const orphanFup = sampleOffer({
    id: "orphan-fup",
    dataFormatted: "3 GB",
    durationDays: 1,
    network: PROD_PK_FUP.replace("1.0 GB", "3.0 GB"),
    packageInfo: PROD_PK_FUP.replace("1.0 GB", "3.0 GB"),
    description: PROD_PK_FUP.replace("1.0 GB", "3.0 GB"),
    notes: "3GB/Day",
  });
  assert.equal(planCardOperatorLabel(orphanFup), null);
  assert.match(cardText(orphanFup), /^1 day\n/i);
  assert.match(String(planCardFairUseHint(orphanFup)), /3 GB\/day/i);
  assertCardSafe(orphanFup, "orphan FUP");

  console.log("2c) Unlimited without upstream FUP gets fallback disclosure");
  const unlimitedBare = sampleOffer({
    id: "unlim-bare",
    dataFormatted: "Unlimited",
    dataUnlimited: true,
    durationDays: 7,
    networks: ["Jazz"],
    packageInfo: "",
    description: "Unlimited · 7 Days",
    notes: "APN: plus",
  });
  assert.equal(planCardFairUseHint(unlimitedBare), "Fair use applies");
  assert.equal(planDetailFairUseOrTerms(unlimitedBare), UNLIMITED_FUP_FALLBACK);
  assertCardSafe(unlimitedBare, "unlimited bare");

  const normalizedDaily = normalizeOffer({
    id: "P8HM06KTX",
    name: "Pakistan 1GB/Day",
    dataGB: 1,
    durationDays: 1,
    priceUSD: 3,
    packageInfo: PROD_PK_FUP,
    description: PROD_PK_FUP,
    notes: "Pakistan 1GB/Day",
    operators: [{ brand: "Jazz" }],
  });
  assert.ok(normalizedDaily);
  assert.equal(normalizedDaily?.dailyHighSpeedLabel, "1 GB/day");
  assert.equal(normalizedDaily?.throttleSpeedLabel, "512 Kbps");
  assert.ok(normalizedDaily?.fairUsePolicy?.toLowerCase().includes("fair use"));
  assert.equal(normalizedDaily?.network, "Jazz");

  console.log("2b) Junk network + speed packageInfo never render as Network");
  const sheesh = sampleOffer({
    id: "pk-sheesh",
    dataFormatted: "2 GB",
    durationDays: 15,
    network: "Sheesh",
    networks: ["Sheesh"],
    packageInfo: "Up to 4G speed",
  });
  assert.equal(planCardOperatorLabel(sheesh), null);
  assert.equal(planDetailOperatorLabel(sheesh), null);
  assert.deepEqual(planDetailNetworkNames(sheesh), []);
  assert.equal(planDetailNetworkTechnology(sheesh), "Up to 4G speed");
  assert.equal(planDetailPackageInfo(sheesh), null);
  assert.equal(cardText(sheesh), "15 days");
  assert.doesNotMatch(cardText(sheesh), /Sheesh|Up to 4G|Network/i);
  assert.equal(
    planCardSecondaryLines(sheesh, {
      isRegionalOrGlobal: false,
      formatValidity: formatValidityCardValue,
    }).some((line) => line.kind === "operator"),
    false
  );
  assertCardSafe(sheesh, "PK Sheesh");

  const speedOnly = sampleOffer({
    id: "pk-up-to-4g",
    dataFormatted: "50 GB",
    durationDays: 30,
    network: "Up to 4G speed",
    packageInfo: "Up to 4G speed",
  });
  assert.equal(isConciseOperatorLabel("Up to 4G speed"), false);
  assert.equal(isConciseOperatorLabel("Sheesh"), false);
  assert.equal(planCardOperatorLabel(speedOnly), null);
  assert.equal(cardText(speedOnly), "30 days");
  assert.doesNotMatch(cardText(speedOnly), /4G|speed|Network/i);
  assert.equal(isForbiddenPlanCardText("Up to 4G speed"), true);
  assert.equal(isForbiddenPlanCardText("Sheesh"), true);
  assertCardSafe(speedOnly, "PK Up to 4G speed");
  console.log("   ok");

  console.log("3) Plan details keeps Fair Use + omits missing/noise fields");
  assert.match(modal, /planDetailFairUseOrTerms/);
  assert.match(modal, /Fair use & speed terms/);
  assert.match(modal, /planDetailNetworkNames/);
  assert.match(modal, /Available networks/);
  assert.match(modal, /planDetailOperatorLabel/);
  assert.match(modal, /planDetailNetworkTechnology/);
  assert.match(modal, /planDetailCoverageCountries/);
  assert.match(modal, /planDetailPackageInfo/);
  assert.match(modal, /planDetailDescription/);
  assert.match(modal, /planDetailNotes/);
  assert.match(modal, /label="Coverage"/);
  assert.match(modal, /label="Operator"/);
  assert.match(modal, /Network technology/);
  assert.match(modal, /Package information/);
  assert.match(modal, /label="APN"/);
  assert.match(modal, /Countries covered/);
  const pkOperator = sampleOffer({
    id: "c9b922d6a687dc41955220eb30283c6e",
    dataFormatted: "502 MB",
    network: "Jazz (Mobilink) Pakistan",
    packageInfo: "",
    description: "502 MB • 1 Days",
    notes: "APN: plus",
    networks: ["Jazz (Mobilink) Pakistan", "APN: plus"],
  });
  assert.deepEqual(planDetailNetworkNames(pkOperator), [
    "Jazz (Mobilink) Pakistan",
  ]);
  assert.equal(planDetailNotes(pkOperator), null);
  assert.equal(isConciseOperatorLabel("APN: plus"), false);

  const roamingOnly = sampleOffer({
    id: "roaming-coverage",
    dataFormatted: "3 GB",
    durationDays: 7,
    networks: [],
    roaming: [
      {
        country: "PK",
        networks: ["Jazz"],
        dataSpeeds: ["4G"],
      },
      {
        country: "AE",
        networks: ["Etisalat"],
        dataSpeeds: ["5G"],
      },
    ],
    packageInfo: "Works on major local networks.",
  });
  assert.deepEqual(planDetailCoverageCountries(roamingOnly), ["PK", "AE"]);
  assert.deepEqual(planDetailNetworkNames(roamingOnly), ["Jazz", "Etisalat"]);
  assert.equal(planDetailPackageInfo(roamingOnly), "Works on major local networks.");
  assert.equal(planDetailPackageInfo(pkFup), null);

  const afSohbat = sampleOffer({
    id: "sohbat-mobile-15days-2gb",
    dataFormatted: "2 GB",
    network: "Sohbat Mobile",
    networks: [
      "Sohbat Mobile",
      "LTE Data-only eSIM.",
      "Rechargeable online.",
      "Operates on the Roshan network in Afghanistan.",
    ],
    dataSpeeds: ["4G"],
    description: "2.0 GB • 15 Days",
    notes: "2 GB - 15 days",
  });
  assertCardSafe(afSohbat, "AF Sohbat");
  assert.deepEqual(planDetailNetworkNames(afSohbat), ["Sohbat Mobile"]);
  console.log("   ok");

  console.log("4) Retail price / provider IDs / checkout targets unchanged");
  assert.equal(afFup.priceUSD, 4.83);
  assert.equal(afFup.id, "PDIRBQAQE");
  assert.equal(
    buildCheckoutHref(afFup, "AF"),
    "/account/esim/buy?offerId=PDIRBQAQE&country=AF"
  );
  assert.equal(
    buildCheckoutHref(pkOperator, "PK"),
    "/account/esim/buy?offerId=c9b922d6a687dc41955220eb30283c6e&country=PK"
  );
  assert.doesNotMatch(helpers, /providerPriceUSD/);
  assert.doesNotMatch(listing, /providerPriceUSD/);
  assert.doesNotMatch(modal, /providerPriceUSD/);
  console.log("   ok");

  console.log("5) Shared listing still covers country/regional/global");
  assert.match(listing, /isRegionalOrGlobal/);
  assert.match(listing, /Coverage details|Plan Details/);
  assert.match(
    listing,
    /resolveCheckoutHref|buildCheckoutHref|PlanBuyNowLink/
  );
  // Coverage line still available via helper for regional/global.
  const regional = sampleOffer({
    id: "regional-1",
    dataFormatted: "5 GB",
    durationDays: 30,
    coveredCountriesCount: 12,
    networks: ["Orange"],
  });
  assert.equal(
    cardText(regional, true),
    "30 days\n12 countries covered\nOrange"
  );
  assert.match(listing, /PlanDetailsModal/);
  assert.match(listing, /dynamic\(/);
  console.log("   ok");

  console.log("6) Voice/SMS metadata on cards when available (existing fields only)");
  const voiceOffer = sampleOffer({
    id: "voice-1",
    dataFormatted: "3 GB",
    durationDays: 7,
    hasVoiceSms: true,
    voiceMinutes: 100,
    smsCount: 50,
    networks: ["Jazz"],
  });
  assert.equal(planCardVoiceSmsLine(voiceOffer), "100 min · 50 SMS");
  assert.equal(
    cardText(voiceOffer),
    "7 days\n100 min · 50 SMS\nJazz"
  );
  assertCardSafe(voiceOffer, "voice+sms");

  const voiceOnly = sampleOffer({
    id: "voice-2",
    hasVoiceSms: true,
    voiceMinutes: 60,
    smsCount: null,
    networks: ["Jazz"],
  });
  assert.equal(planCardVoiceSmsLine(voiceOnly), "60 min");
  assert.match(cardText(voiceOnly), /60 min/);
  assert.doesNotMatch(cardText(voiceOnly), /SMS/);

  const voiceFlagOnly = sampleOffer({
    id: "voice-3",
    hasVoiceSms: true,
    networks: ["Jazz"],
  });
  assert.equal(planCardVoiceSmsLine(voiceFlagOnly), "Voice & SMS included");
  assert.match(cardText(voiceFlagOnly), /Voice & SMS included/);

  const dataOnly = sampleOffer({
    id: "data-only",
    hasVoiceSms: false,
    voiceMinutes: 100,
    smsCount: 50,
    networks: ["Jazz"],
  });
  assert.equal(planCardVoiceSmsLine(dataOnly), null);
  assert.equal(cardText(dataOnly), "7 days\nJazz");
  assert.doesNotMatch(cardText(pkFup), /Voice|SMS|min/);
  assert.match(helpers, /kind: "voice"/);
  assert.match(cardSource, /planCardLineLabel\(line\.kind\)/);
  console.log("   ok");

  console.log("7) Modal title helpers stay non-duplicate");
  const structured = "1 GB · Valid for 7 days";
  assert.equal(
    planDetailsExtraName(
      sampleOffer({ name: "1 GB · Valid for 7 days", dataFormatted: "1 GB" }),
      structured
    ),
    null
  );
  assert.equal(
    planDetailsExtraName(
      sampleOffer({ name: "1 GB • 7 Days", dataFormatted: "1 GB" }),
      structured
    ),
    null
  );
  assert.equal(
    planDetailsExtraName(
      sampleOffer({
        name: "Pakistan Traveler Pack",
        dataFormatted: "1 GB",
        id: "abc",
      }),
      structured
    ),
    "Pakistan Traveler Pack"
  );
  assert.match(modal, /destinationDisplayName/);
  assert.match(modal, /planDetailsExtraName/);
  assert.match(modal, /planTitle/);
  assert.doesNotMatch(modal, /coverageFocused \? "Coverage details"/);
  assert.doesNotMatch(modal, /: offer\.name\}/);
  assert.match(modal, /showCoverageFirst/);
  assert.match(
    modal,
    /showCoverageFirst\s*\?\s*countriesCoveredSection\s*:\s*null/
  );
  console.log("   ok");

  console.log("PASS plan_card_presentation_qa");
}

main();
