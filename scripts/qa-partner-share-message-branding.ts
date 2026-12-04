/**
 * Offline QA: partner eSIM share message branding (copy / WhatsApp / Web Share).
 * No DB. No token mint. No public share page or install changes.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { BRAND_NAME } from "../app/lib/brand";
import {
  buildAbsoluteShareUrl,
  buildPartnerShareCleanPlanLabel,
  buildPartnerShareClipboardText,
  buildPartnerShareIntroLine,
  buildPartnerSharePackageLabel,
  buildPartnerWebSharePayload,
  buildPartnerWhatsAppShareHref,
  countShareUrlOccurrences,
  resolvePartnerShareDisplayName,
  stripLeadingDestinationFromPlanName,
} from "../app/lib/partner/partnerShareCopy";

const root = join(__dirname, "..");

function read(rel: string): string {
  return readFileSync(join(root, rel), "utf8");
}

function main() {
  assert.equal(resolvePartnerShareDisplayName(null), BRAND_NAME);
  assert.equal(resolvePartnerShareDisplayName(""), BRAND_NAME);
  assert.equal(resolvePartnerShareDisplayName("Rana Travel"), "Rana Travel");
  assert.equal(resolvePartnerShareDisplayName("<ABC Tours>"), "ABC Tours");

  assert.equal(
    stripLeadingDestinationFromPlanName("Pakistan 100MB 7Days", "Pakistan"),
    "100MB 7Days"
  );
  assert.equal(
    buildPartnerShareCleanPlanLabel({
      destination: "Pakistan",
      planName: "Pakistan 100MB 7Days",
      dataAllowance: "102 MB",
      validity: "7 Days",
    }),
    "100MB (7 Days)"
  );
  assert.equal(
    buildPartnerSharePackageLabel({
      destination: "Pakistan",
      planName: "Pakistan 100MB 7Days",
      dataAllowance: "102 MB",
      validity: "7 Days",
    }),
    "Pakistan — 100MB (7 Days)"
  );
  console.log("PASS partner_share_plan_label_dedupe");

  const shareUrl = buildAbsoluteShareUrl(
    "/share/abcdefghijklmnopqrstuvwxyz0123456789ABCDE",
    "https://partneresim.com"
  );
  assert.match(shareUrl, /^https:\/\/partneresim\.com\/share\//);
  assert.doesNotMatch(shareUrl, /mapesim\.com/);

  const branded = {
    shareUrl,
    partnerDisplayName: "Rana Travel",
    destination: "Pakistan",
    planName: "Pakistan 100MB 7Days",
    dataAllowance: "102 MB",
    validity: "7 Days",
  };

  const intro = buildPartnerShareIntroLine(branded);
  assert.equal(
    intro,
    "Your eSIM is Ready\n\nDestination: Pakistan\nPlan: 100MB (7 Days)\nIssued by: Rana Travel"
  );
  assert.doesNotMatch(intro, /Pakistan Pakistan/);
  assert.doesNotMatch(intro, /102 MB/);
  assert.match(intro, /Issued by: Rana Travel/);

  const clipboard = buildPartnerShareClipboardText(branded);
  assert.equal(
    clipboard,
    `${intro}\n\nView your QR code and installation steps:\n${shareUrl}`
  );
  assert.equal(countShareUrlOccurrences(clipboard, shareUrl), 1);

  const waHref = buildPartnerWhatsAppShareHref(branded);
  assert.match(waHref, /^https:\/\/wa\.me\/\?text=/);
  assert.equal(
    decodeURIComponent(new URL(waHref).searchParams.get("text") || ""),
    clipboard
  );

  const web = buildPartnerWebSharePayload(branded);
  assert.equal(web.title, "Your eSIM is Ready");
  assert.equal(web.text, intro);
  assert.equal(web.url, shareUrl);
  assert.equal(web.text.includes(shareUrl), false);

  const mapFallback = buildPartnerShareClipboardText({
    shareUrl,
    destination: "Japan",
    dataAllowance: "1 GB",
    validity: "30 Days",
  });
  assert.equal(
    mapFallback,
    `Your eSIM is Ready\n\nDestination: Japan\nPlan: 1GB (30 Days)\nIssued by: ${BRAND_NAME}\n\nView your QR code and installation steps:\n${shareUrl}`
  );
  console.log("PASS partner_share_message_branding_payloads");

  const copySrc = read("app/lib/partner/partnerShareCopy.ts");
  const controls = read("app/components/partner/PartnerEsimShareControls.tsx");
  const install = read("app/components/partner/PartnerEsimInstallPanel.tsx");
  const card = read("app/components/partner/PartnerEsimOrderCard.tsx");
  const detail = read("app/partner/(portal)/orders/[orderId]/page.tsx");
  const token = read("app/lib/partner/partnerEsimShareToken.ts");
  const sharePage = read("app/share/[token]/page.tsx");

  assert.match(copySrc, /partnerDisplayName/);
  assert.match(copySrc, /buildPartnerShareClipboardText/);
  assert.match(copySrc, /Issued by:/);
  assert.match(controls, /buildPartnerShareClipboardText/);
  assert.match(controls, /partnerDisplayName/);
  assert.match(controls, /resolvePartnerSiteOrigin/);
  assert.doesNotMatch(controls, /window\.location\.origin/);
  assert.match(install, /partnerDisplayName/);
  assert.match(card, /partnerDisplayName/);
  assert.match(detail, /getPartnerShareBranding/);
  assert.match(detail, /partnerDisplayName/);
  assert.doesNotMatch(detail, /createPartnerEsimShareToken/);
  assert.doesNotMatch(copySrc, /createPartnerEsimShareToken|prisma/);
  assert.doesNotMatch(controls, /prisma\.|walletPurchase|confirmWallet/);
  // Token mint + public share page remain untouched by this messaging change.
  assert.match(token, /buildPartnerEsimSharePath/);
  assert.match(sharePage, /getPartnerEsimSharePageData/);
  assert.doesNotMatch(sharePage, /buildPartnerShareClipboardText/);
  console.log("PASS partner_share_message_branding_wiring");

  console.log("OK qa-partner-share-message-branding");
}

main();
