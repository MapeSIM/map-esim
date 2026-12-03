/**
 * Offline-safe revenue accounting helpers (no Prisma / server-only imports).
 */

export const BUSINESS_EXPENSE_CATEGORIES = [
  "VPS_HOSTING",
  "MARKETING",
  "DOMAIN",
  "PAYMENT_GATEWAY",
  "OTHER",
] as const;

export type BusinessExpenseCategoryName =
  (typeof BUSINESS_EXPENSE_CATEGORIES)[number];

export const BUSINESS_EXPENSE_CATEGORY_LABELS: Record<
  BusinessExpenseCategoryName,
  string
> = {
  VPS_HOSTING: "VPS / hosting",
  MARKETING: "Marketing",
  DOMAIN: "Domain",
  PAYMENT_GATEWAY: "Payment / gateway",
  OTHER: "Other",
};

/** Expense amount bounds (USD cents). */
export const BUSINESS_EXPENSE_MIN_CENTS = 1; // $0.01
export const BUSINESS_EXPENSE_MAX_CENTS = 100_000_000; // $1,000,000.00

export const BUSINESS_EXPENSE_TITLE_MAX = 120;
export const BUSINESS_EXPENSE_NOTES_MAX = 1000;
export const ACCOUNTANT_NOTE_BODY_MAX = 4000;

export function isBusinessExpenseCategoryName(
  raw: string | null | undefined
): raw is BusinessExpenseCategoryName {
  return BUSINESS_EXPENSE_CATEGORIES.includes(
    (raw ?? "").trim() as BusinessExpenseCategoryName
  );
}

/** Parse YYYY-MM-DD into UTC midnight. Rejects invalid calendar dates. */
export function parseUtcDateOnly(raw: unknown): Date | null {
  if (typeof raw !== "string") return null;
  const value = raw.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [yRaw, mRaw, dRaw] = value.split("-");
  const year = Number(yRaw);
  const month = Number(mRaw);
  const day = Number(dRaw);
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day)
  ) {
    return null;
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return date;
}

export function formatUtcDateOnly(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}
