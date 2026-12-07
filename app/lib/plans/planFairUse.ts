/**
 * Fair Use / daily high-speed helpers (display + light parsing).
 * Pure — no Prisma / VeSIM network / pricing side effects.
 */

/** Shown when an unlimited plan has no upstream FUP/daily figures. */
export const UNLIMITED_FUP_FALLBACK =
  "Unlimited plans include a fair-use high-speed allowance; after that, speeds may be reduced. Exact daily limits vary by package.";

const FAIR_USE_OR_THROTTLE_RE =
  /fair\s*use|fair\s*usage|speed\s*reduc|throttl|\bkbps\b|\bmbps\b.*reduc|after\s+your\s+full[- ]speed|high\s*data\s*consumption|reduced\s+speeds?/i;

const DAILY_HIGH_SPEED_RE =
  /(\d+(?:\.\d+)?)\s*(MB|GB|TB)\s*(?:\/|\s+per\s+)\s*day\b|(\d+(?:\.\d+)?)\s*(MB|GB|TB)\s*\/\s*Day\b|daily\s+high[- ]?speed(?:\s+data)?(?:\s*(?:of|:)?\s*(\d+(?:\.\d+)?)\s*(MB|GB|TB))?/i;

const THROTTLE_SPEED_RE =
  /(?:reduced\s+to|throttl(?:ed|ing)?\s+to|speed(?:s)?\s+(?:may\s+be\s+)?reduced\s+to)\s*(\d+(?:\.\d+)?)\s*(Kbps|Mbps|Gbps)/i;

const DATA_VALIDITY_PREFIX_RE =
  /^\s*[\d.]+(\.\d+)?\s*(MB|GB|TB)\s*[•·\-–]\s*\d+\s*Days?\b\s*[-–—:]?\s*/i;

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function firstNonEmptyString(...values: unknown[]): string | null {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return null;
}

function collectTextCandidates(raw: Record<string, unknown>): string[] {
  const out: string[] = [];
  const push = (value: unknown) => {
    if (typeof value === "string" && value.trim()) out.push(value.trim());
  };

  push(raw.fup);
  push(raw.fairUsage);
  push(raw.fair_use);
  push(raw.fair_usage);
  push(raw.fairUsePolicy);
  push(raw.dailyLimit);
  push(raw.daily_limit);
  push(raw.speedLimit);
  push(raw.speed_limit);
  push(raw.throttle);
  push(raw.dataCap);
  push(raw.data_cap);
  push(raw.packageInfo);
  push(raw.description);
  push(raw.notes);
  push(raw.shortNotes);
  push(raw.network);
  push(raw.name);
  push(raw.title);

  const detail = asRecord(raw.packageDetail) ?? asRecord(raw.package_detail);
  if (detail) {
    for (const value of Object.values(detail)) push(value);
  }

  const metadata = asRecord(raw.metadata);
  if (metadata) {
    for (const value of Object.values(metadata)) push(value);
  }

  return out;
}

/** Legal / throttle prose (not a short GB/day nickname alone). */
export function looksLikeFairUseLegalText(
  value: string | null | undefined
): boolean {
  const v = (value ?? "").trim();
  if (!v) return false;
  return FAIR_USE_OR_THROTTLE_RE.test(v);
}

export function looksLikeFairUseOrThrottleText(
  value: string | null | undefined
): boolean {
  const v = (value ?? "").trim();
  if (!v) return false;
  if (looksLikeFairUseLegalText(v)) return true;
  if (DAILY_HIGH_SPEED_RE.test(v)) return true;
  return false;
}

/** Normalize "1.0 GB/Day" → "1 GB/day". */
export function extractDailyHighSpeedLabel(
  value: string | null | undefined
): string | null {
  const v = (value ?? "").trim();
  if (!v) return null;

  const slash = v.match(
    /(\d+(?:\.\d+)?)\s*(MB|GB|TB)\s*(?:\/|\s+per\s+)\s*days?\b/i
  );
  if (slash) {
    const amount = Number(slash[1]);
    const unit = slash[2].toUpperCase();
    if (!Number.isFinite(amount) || amount <= 0) return null;
    const pretty = Number.isInteger(amount)
      ? String(amount)
      : String(Number(amount.toFixed(1)));
    return `${pretty} ${unit}/day`;
  }

  const daily = v.match(
    /daily\s+high[- ]?speed(?:\s+data)?(?:\s*(?:of|:)?\s*(\d+(?:\.\d+)?)\s*(MB|GB|TB))?/i
  );
  if (daily?.[1] && daily[2]) {
    const amount = Number(daily[1]);
    const unit = daily[2].toUpperCase();
    if (!Number.isFinite(amount) || amount <= 0) return null;
    const pretty = Number.isInteger(amount)
      ? String(amount)
      : String(Number(amount.toFixed(1)));
    return `${pretty} ${unit}/day`;
  }

  return null;
}

export function extractThrottleSpeedLabel(
  value: string | null | undefined
): string | null {
  const v = (value ?? "").trim();
  if (!v) return null;
  const match = v.match(THROTTLE_SPEED_RE);
  if (!match) return null;
  return `${match[1]} ${match[2]}`;
}

/**
 * Prefer a dedicated FUP paragraph; strip leading "N GB • N Days -" when present.
 */
export function extractFairUsePolicyText(
  value: string | null | undefined
): string | null {
  const v = (value ?? "").trim();
  if (!v) return null;
  if (!looksLikeFairUseOrThrottleText(v)) return null;

  const withoutPrefix = v.replace(DATA_VALIDITY_PREFIX_RE, "").trim();
  if (withoutPrefix && looksLikeFairUseOrThrottleText(withoutPrefix)) {
    return withoutPrefix;
  }
  return v;
}

export type NormalizedFairUseFields = {
  fairUsePolicy: string | null;
  dailyHighSpeedLabel: string | null;
  throttleSpeedLabel: string | null;
};

/**
 * Pull FUP / daily high-speed / throttle labels from a raw or normalized offer blob.
 */
export function normalizeFairUseFields(
  raw: Record<string, unknown>
): NormalizedFairUseFields {
  const texts = collectTextCandidates(raw);

  let fairUsePolicy: string | null = null;
  let dailyHighSpeedLabel: string | null = null;
  let throttleSpeedLabel: string | null = null;

  const dedicated = firstNonEmptyString(
    raw.fup,
    raw.fairUsage,
    raw.fair_use,
    raw.fair_usage,
    raw.fairUsePolicy
  );
  if (dedicated) {
    fairUsePolicy = extractFairUsePolicyText(dedicated) || dedicated;
  }

  for (const text of texts) {
    if (!dailyHighSpeedLabel) {
      dailyHighSpeedLabel = extractDailyHighSpeedLabel(text);
    }
    if (!throttleSpeedLabel) {
      throttleSpeedLabel = extractThrottleSpeedLabel(text);
    }
    if (!fairUsePolicy) {
      fairUsePolicy = extractFairUsePolicyText(text);
    }
  }

  return { fairUsePolicy, dailyHighSpeedLabel, throttleSpeedLabel };
}

/**
 * Concise card/checkout hint. Never returns the long legal dump.
 */
export function buildFairUseHint(input: {
  dataUnlimited?: boolean | null;
  dailyHighSpeedLabel?: string | null;
  throttleSpeedLabel?: string | null;
  fairUsePolicy?: string | null;
}): string | null {
  const daily = (input.dailyHighSpeedLabel ?? "").trim();
  if (daily) {
    const throttle = (input.throttleSpeedLabel ?? "").trim();
    return throttle
      ? `${daily} high-speed · then ${throttle}`
      : `${daily} high-speed`;
  }

  if (input.dataUnlimited) {
    return "Fair use applies";
  }

  const policy = (input.fairUsePolicy ?? "").trim();
  if (policy && looksLikeFairUseOrThrottleText(policy)) {
    return "Fair use applies";
  }
  return null;
}

/**
 * Full Fair Use disclosure for details / checkout / partner modal.
 * Unlimited without upstream text → standard fallback.
 */
export function resolveFairUseDisclosure(input: {
  dataUnlimited?: boolean | null;
  fairUsePolicy?: string | null;
  dailyHighSpeedLabel?: string | null;
  throttleSpeedLabel?: string | null;
}): string | null {
  const policy = (input.fairUsePolicy ?? "").trim();
  if (policy) return policy;

  const daily = (input.dailyHighSpeedLabel ?? "").trim();
  const throttle = (input.throttleSpeedLabel ?? "").trim();
  if (daily && throttle) {
    return `High-speed data: ${daily}. After that, speeds may be reduced to ${throttle}.`;
  }
  if (daily) {
    return `High-speed data: ${daily}. After that, speeds may be reduced under the carrier fair-use policy.`;
  }

  if (input.dataUnlimited) return UNLIMITED_FUP_FALLBACK;
  return null;
}
