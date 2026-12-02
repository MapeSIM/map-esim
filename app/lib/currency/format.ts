import {
  DEFAULT_CURRENCY,
  FALLBACK_USD_RATES,
  type CurrencyCode,
} from "@/app/lib/currency/currencies";

export type CurrencyRates = Record<CurrencyCode, number>;

/**
 * Merge live `/api/currency/rates` into fallbacks while always pinning PKR
 * to MAP's fixed retail rate. Stale HTTP/CDN bodies must never overwrite PKR.
 */
export function mergeUsdCurrencyRatesWithFixedPkr(
  liveRates: Partial<Record<string, unknown>> | null | undefined
): CurrencyRates {
  const merged: CurrencyRates = { ...FALLBACK_USD_RATES };

  if (liveRates && typeof liveRates === "object") {
    for (const code of Object.keys(FALLBACK_USD_RATES) as CurrencyCode[]) {
      if (code === "PKR") continue;
      const value = liveRates[code];
      if (typeof value === "number" && Number.isFinite(value) && value > 0) {
        merged[code] = value;
      }
    }
  }

  merged.PKR = FALLBACK_USD_RATES.PKR;
  return merged;
}

export function convertFromUsd(
  amountUsd: number,
  currency: CurrencyCode,
  rates: CurrencyRates = FALLBACK_USD_RATES
): number {
  const rate = rates[currency] ?? FALLBACK_USD_RATES[currency] ?? 1;
  return amountUsd * rate;
}

export function formatMoney(
  amountUsd: number | null | undefined,
  currency: CurrencyCode = DEFAULT_CURRENCY,
  rates: CurrencyRates = FALLBACK_USD_RATES
): string {
  if (amountUsd === null || amountUsd === undefined || !Number.isFinite(amountUsd)) {
    return "—";
  }

  const converted = convertFromUsd(amountUsd, currency, rates);

  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency,
    currencyDisplay: "narrowSymbol",
    minimumFractionDigits: currency === "PKR" ? 0 : 2,
    maximumFractionDigits: currency === "PKR" ? 0 : 2,
  }).format(converted);
}
