/**
 * Safe Partner share-control copy. Never includes ICCID, LPA, SM-DP+,
 * activation codes, wallet, discount, or payment data.
 */

import { BRAND_NAME } from "@/app/lib/brand";
import { displayShareCompanyName } from "@/app/lib/partner/partnerShareBrandingValidate";

export type PartnerSharePackageFields = {
  destination?: string | null;
  planName?: string | null;
  dataAllowance?: string | null;
  validity?: string | null;
};

export type PartnerShareCopyInput = PartnerSharePackageFields & {
  shareUrl: string;
  /** Partner share-settings company name (display-sanitized; falls back to MAP). */
  partnerDisplayName?: string | null;
};

const OMITTED_FIELD =
  /^(not available|n\/a|null|undefined|none|—|-|\.)$/i;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function sanitizeShareField(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().replace(/\s+/g, " ");
  if (!trimmed || OMITTED_FIELD.test(trimmed)) return null;
  if (trimmed.length > 80) return null;
  if (/https?:\/\//i.test(trimmed) || /\/share\//i.test(trimmed)) return null;
  const compact = trimmed.replace(/\s+/g, "");
  if (/^\d{15,22}$/.test(compact)) return null;
  const lower = trimmed.toLowerCase();
  if (
    lower.includes("iccid") ||
    lower.includes("lpa:") ||
    lower.includes("smdp") ||
    lower.includes("activation code") ||
    lower.includes("wallet") ||
    lower.includes("discount") ||
    lower.includes("provider")
  ) {
    return null;
  }
  return trimmed;
}

/** Selected share-settings name, or MAP brand fallback. */
export function resolvePartnerShareDisplayName(
  value: string | null | undefined
): string {
  return displayShareCompanyName(value) || BRAND_NAME;
}

function normalizeDaysLabel(raw: string): string {
  const m = raw.trim().match(/^(\d+)\s*days?$/i);
  if (m) return `${m[1]} Days`;
  return raw.trim().replace(/\s+/g, " ");
}

function compactDataLabel(raw: string): string {
  return raw
    .trim()
    .replace(/\s+/g, " ")
    .replace(/(\d+(?:\.\d+)?)\s*(MB|GB|TB)\b/i, "$1$2");
}

/** Strip a leading destination/country token from a plan name ("Pakistan 100MB…" → "100MB…"). */
export function stripLeadingDestinationFromPlanName(
  planName: string,
  destination: string | null | undefined
): string {
  const plan = planName.trim().replace(/\s+/g, " ");
  const dest = (destination ?? "").trim();
  if (!dest || !plan) return plan;
  const re = new RegExp(`^${escapeRegExp(dest)}(?:\\s+|\\s*[—-]\\s*)`, "i");
  const stripped = plan.replace(re, "").trim();
  return stripped || plan;
}

/**
 * Clean plan label for share messages: "100MB (7 Days)".
 * Drops repeated country prefixes and redundant size/days parentheses.
 */
export function buildPartnerShareCleanPlanLabel(
  input: PartnerSharePackageFields
): string | null {
  const destination = sanitizeShareField(input.destination);
  const rawPlanName = sanitizeShareField(input.planName);
  const dataAllowance = sanitizeShareField(input.dataAllowance);
  const validity = sanitizeShareField(input.validity);

  const planName = rawPlanName
    ? stripLeadingDestinationFromPlanName(rawPlanName, destination)
    : null;

  let data: string | null = null;
  let days: string | null = null;

  if (planName) {
    const structured = planName.match(
      /^(\d+(?:\.\d+)?\s*(?:MB|GB|TB))\s+(\d+\s*Days?)$/i
    );
    if (structured) {
      data = compactDataLabel(structured[1]);
      days = normalizeDaysLabel(structured[2]);
    }
  }

  if (!data && dataAllowance) {
    data = compactDataLabel(dataAllowance);
  }
  if (!days && validity) {
    days = normalizeDaysLabel(validity);
  }

  // Prefer structured data+days; avoid appending redundant "(102 MB, 7 Days)"
  // when planName already encoded the offer.
  if (data && days) return `${data} (${days})`;
  if (planName && !data && !days) return planName;
  if (data) return data;
  if (days) return days;
  return null;
}

/**
 * Package label with country: "Pakistan — 100MB (7 Days)".
 * Never "Pakistan Pakistan 100MB 7Days (102 MB, 7 Days)".
 */
export function buildPartnerSharePackageLabel(
  input: PartnerSharePackageFields
): string | null {
  const destination = sanitizeShareField(input.destination);
  const plan = buildPartnerShareCleanPlanLabel(input);
  if (destination && plan) return `${destination} — ${plan}`;
  if (destination) return destination;
  if (plan) return plan;
  return null;
}

export function buildAbsoluteShareUrl(sharePath: string, origin: string): string {
  const path = (sharePath ?? "").trim();
  if (!path.startsWith("/share/")) {
    throw new Error("not_a_share_path");
  }
  if (path.includes("?") || path.includes("#") || path.includes("iccid")) {
    throw new Error("unsafe_share_path");
  }
  const cleanOrigin = (origin ?? "").trim().replace(/\/+$/, "");
  if (!/^https?:\/\/[A-Za-z0-9.-]+(?::\d+)?$/.test(cleanOrigin)) {
    throw new Error("unsafe_origin");
  }
  return `${cleanOrigin}${path}`;
}

export function countShareUrlOccurrences(haystack: string, shareUrl: string): number {
  const url = (shareUrl ?? "").trim();
  if (!url) return 0;
  let count = 0;
  let from = 0;
  while (from <= haystack.length) {
    const at = haystack.indexOf(url, from);
    if (at === -1) break;
    count += 1;
    from = at + url.length;
  }
  return count;
}

/**
 * Short intro used by Web Share `text` (URL passed separately).
 * Keeps destination / plan / white-label brand without repeating country in Plan.
 */
export function buildPartnerShareIntroLine(
  input: PartnerSharePackageFields & {
    partnerDisplayName?: string | null;
  }
): string {
  const partner = resolvePartnerShareDisplayName(input.partnerDisplayName);
  const destination = sanitizeShareField(input.destination) || "your destination";
  const plan = buildPartnerShareCleanPlanLabel(input) || "eSIM";
  return `Your eSIM is Ready\n\nDestination: ${destination}\nPlan: ${plan}\nIssued by: ${partner}`;
}

/** Full share message (structured body + activation URL) — Copy + WhatsApp. */
export function buildPartnerShareClipboardText(
  input: PartnerShareCopyInput
): string {
  const shareUrl = (input.shareUrl ?? "").trim();
  const text = `${buildPartnerShareIntroLine(input)}\n\nView your QR code and installation steps:\n${shareUrl}`;
  if (countShareUrlOccurrences(text, shareUrl) !== 1) {
    throw new Error("share_payload_url_count");
  }
  assertSafeSharePayload(text);
  return text;
}

export function buildPartnerShareWhatsAppText(
  input: PartnerShareCopyInput
): string {
  return buildPartnerShareClipboardText(input);
}

export function buildPartnerWhatsAppShareHref(
  input: PartnerShareCopyInput
): string {
  return `https://wa.me/?text=${encodeURIComponent(
    buildPartnerShareWhatsAppText(input)
  )}`;
}

export function buildPartnerWebSharePayload(input: PartnerShareCopyInput): {
  title: string;
  text: string;
  url: string;
} {
  const shareUrl = (input.shareUrl ?? "").trim();
  const text = buildPartnerShareIntroLine(input);
  const payload = {
    title: "Your eSIM is Ready",
    text,
    url: shareUrl,
  };
  if (countShareUrlOccurrences(`${payload.text}\n${payload.url}`, shareUrl) !== 1) {
    throw new Error("share_payload_url_count");
  }
  assertSafeSharePayload(payload.title);
  assertSafeSharePayload(payload.text);
  assertSafeSharePayload(payload.url);
  return payload;
}

export function assertSafeSharePayload(value: string): void {
  const lower = value.toLowerCase();
  if (
    lower.includes("iccid") ||
    lower.includes("lpa:") ||
    lower.includes("smdp") ||
    lower.includes("activation code") ||
    lower.includes("wallet") ||
    lower.includes("discount") ||
    lower.includes("provider")
  ) {
    throw new Error("share_payload_contains_sensitive_data");
  }
  if (/\bundefined\b|\bnull\b/i.test(value)) {
    throw new Error("share_payload_contains_placeholder");
  }
}
