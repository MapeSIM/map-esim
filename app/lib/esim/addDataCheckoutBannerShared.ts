/**
 * Pure Add Data / checkout banner helpers (offline-QA safe).
 */

export type AddDataCheckoutBannerVariant = "topup" | "expired";

export function normalizeIccidLast4ForBanner(
  raw: string | null | undefined
): string | null {
  const digits = (raw ?? "").replace(/\D/g, "");
  if (digits.length < 4) return null;
  return digits.slice(-4);
}

export function formatAddDataTopUpEsimLabel(
  iccidLast4: string | null | undefined
): string {
  const last4 = normalizeIccidLast4ForBanner(iccidLast4);
  return last4 ? `eSIM ···${last4}` : "your existing eSIM";
}

export const ADD_DATA_TOPUP_BANNER_TITLE =
  "Adding Data to Existing eSIM (ICCID top-up)";

export function addDataTopUpBannerBody(
  iccidLast4: string | null | undefined
): string {
  const label = formatAddDataTopUpEsimLabel(iccidLast4);
  return `This purchase tops up ${label} — no new eSIM or QR is created. Remaining data is used first, then this plan activates on the same ICCID.`;
}

export const ADD_DATA_EXPIRED_BANNER_TITLE =
  "This eSIM has Expired and cannot be recharged";

export const ADD_DATA_EXPIRED_BANNER_BODY =
  "Checkout creates a brand-new eSIM with a new QR. It will not top up the expired ICCID.";

export function parseAddDataCheckoutBannerParam(
  raw: string | null | undefined
): AddDataCheckoutBannerVariant | null {
  const value = (raw ?? "").trim().toLowerCase();
  if (value === "topup" || value === "expired") return value;
  return null;
}
