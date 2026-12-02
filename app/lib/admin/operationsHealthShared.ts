/**
 * Pure Admin Operations health status helpers (offline-QA safe).
 * No Prisma, no network, no secret values.
 */

export const HEALTH_STATUSES = [
  "HEALTHY",
  "DEGRADED",
  "UNAVAILABLE",
  "NOT_CONFIGURED",
  "NOT_IMPLEMENTED",
  "UNKNOWN",
] as const;

export type HealthStatus = (typeof HEALTH_STATUSES)[number];

export const DATA_FRESHNESS = [
  "LIVE_LOCAL",
  "DATABASE_DERIVED",
  "CONFIGURATION_DERIVED",
  "NOT_AVAILABLE",
] as const;

export type DataFreshness = (typeof DATA_FRESHNESS)[number];

export const APP_ENV_LABELS = [
  "development",
  "staging",
  "production",
  "unknown",
] as const;

export type AppEnvLabel = (typeof APP_ENV_LABELS)[number];

export const CSP_MODES = ["report-only", "enforced", "unknown"] as const;
export type CspMode = (typeof CSP_MODES)[number];

export const HSTS_EXPECTATIONS = [
  "expected",
  "not_expected",
  "unknown",
] as const;
export type HstsExpectation = (typeof HSTS_EXPECTATIONS)[number];

export const PROVIDER_MODE_LABELS = [
  "staging",
  "production",
  "unknown",
] as const;
export type ProviderModeLabel = (typeof PROVIDER_MODE_LABELS)[number];

export const BROKER_HOST_CLASSES = [
  "STAGING_APPROVED",
  "LIVE_UNCONFIRMED",
  "INVALID",
  "MISSING",
  "UNKNOWN",
] as const;
export type BrokerHostClass = (typeof BROKER_HOST_CLASSES)[number];

export type OpsWarningCode =
  | "CRITICAL_RECONCILIATION"
  | "HIGH_RECONCILIATION"
  | "PROVIDER_UNCERTAIN"
  | "REFUND_PENDING"
  | "EMAIL_FAILURES"
  | "SMTP_NOT_CONFIGURED"
  | "VESIM_LIVE_UNCONFIRMED"
  | "VESIM_INVALID"
  | "PAYMENT_NOT_IMPLEMENTED"
  | "GUEST_CHECKOUT_DISABLED"
  | "DATABASE_UNHEALTHY"
  | "DEPLOYMENT_VERSION_UNAVAILABLE"
  | "ICCID_KEY_MISSING"
  | "AUTH_SECRET_MISSING"
  | "OPERATIONAL_CONTROL_PAUSED"
  | "TRANSACTIONS_PAUSED";

export type OpsWarning = {
  code: OpsWarningCode;
  severity: "critical" | "high" | "info";
  message: string;
  href?: string;
};

export function isHealthStatus(raw: string | null | undefined): raw is HealthStatus {
  return (HEALTH_STATUSES as readonly string[]).includes((raw ?? "").trim());
}

export function sanitizeHealthStatus(
  raw: string | null | undefined
): HealthStatus {
  const v = (raw ?? "").trim().toUpperCase();
  return isHealthStatus(v) ? v : "UNKNOWN";
}

/** Map DB probe outcomes to allowlisted statuses only. */
export function mapDatabaseProbeToStatus(input: {
  ok: boolean;
  timedOut?: boolean;
  errorCode?: string | null;
}): HealthStatus {
  if (input.ok) return "HEALTHY";
  if (input.timedOut) return "DEGRADED";
  const code = (input.errorCode ?? "").trim().toUpperCase();
  if (code === "P1001" || code === "P1000" || code === "UNAVAILABLE") {
    return "UNAVAILABLE";
  }
  if (code) return "DEGRADED";
  return "UNAVAILABLE";
}

export function classifyAppEnvironment(input: {
  nodeEnv?: string | null;
  vesimMode?: string | null;
}): AppEnvLabel {
  const node = (input.nodeEnv ?? "").trim().toLowerCase();
  if (node === "production") return "production";
  if (node === "test") return "development";
  if (node === "development") {
    const vesim = (input.vesimMode ?? "").trim().toLowerCase();
    if (vesim === "staging") return "staging";
    return "development";
  }
  return "unknown";
}

/** Safe deploy/version token — reject secrets-shaped values. */
export function sanitizeDeploymentVersion(
  raw: string | null | undefined
): string | null {
  const v = (raw ?? "").trim();
  if (!v || v.length > 64) return null;
  if (!/^[A-Za-z0-9._@+/-]+$/.test(v)) return null;
  if (/secret|password|token|key=/i.test(v)) return null;
  return v;
}

export function pickDeploymentVersion(env: {
  MAP_ESIM_DEPLOYMENT_VERSION?: string | null;
  APP_VERSION?: string | null;
  VERCE_GIT_COMMIT_SHA?: string | null;
  VERCEL_GIT_COMMIT_SHA?: string | null;
}): string | null {
  return (
    sanitizeDeploymentVersion(env.MAP_ESIM_DEPLOYMENT_VERSION) ??
    sanitizeDeploymentVersion(env.APP_VERSION) ??
    sanitizeDeploymentVersion(env.VERCEL_GIT_COMMIT_SHA) ??
    sanitizeDeploymentVersion(env.VERCE_GIT_COMMIT_SHA) ??
    null
  );
}

export function classifyAuthUrlSecure(input: {
  nodeEnv?: string | null;
  authUrl?: string | null;
}): "yes" | "no" | "unknown" {
  const authUrl = (input.authUrl ?? "").trim().toLowerCase();
  if (!authUrl) return "unknown";
  if (authUrl.includes("localhost") || authUrl.includes("127.0.0.1")) {
    return "no";
  }
  if (!authUrl.startsWith("https://")) return "no";
  return "yes";
}

export function classifyHstsExpectation(input: {
  nodeEnv?: string | null;
  authUrl?: string | null;
}): HstsExpectation {
  const node = (input.nodeEnv ?? "").trim();
  if (node !== "production") return "not_expected";
  const auth = classifyAuthUrlSecure(input);
  if (auth === "yes") return "expected";
  if (auth === "no") return "not_expected";
  return "unknown";
}

/** Project currently ships CSP Report-Only only. */
export function classifyCspMode(): CspMode {
  return "report-only";
}

export function formatAgeMs(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms) || ms < 0) return "—";
  const sec = Math.floor(ms / 1000);
  if (sec < 60) return `${sec}s`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m`;
  const hr = Math.floor(min / 60);
  if (hr < 48) return `${hr}h`;
  const days = Math.floor(hr / 24);
  return `${days}d`;
}

export function formatUtcTimestamp(value: Date | null | undefined): string {
  if (!value || !(value instanceof Date) || !Number.isFinite(value.getTime())) {
    return "—";
  }
  try {
    return value.toISOString().replace("T", " ").slice(0, 19) + " UTC";
  } catch {
    return "—";
  }
}

export type OpsWarningInput = {
  databaseStatus: HealthStatus;
  criticalPriorityCount: number;
  highPriorityCount: number;
  providerUncertainCount: number;
  refundPendingCount: number;
  failedEmailCount: number;
  billingSmtpConfigured: boolean;
  /** When set, SMTP warning uses all four channels instead of billing-only. */
  smtpChannelsConfigured?: boolean;
  vesimConfigValid: boolean;
  vesimMode: ProviderModeLabel;
  vesimHostClass: BrokerHostClass;
  guestCheckoutEnabled: boolean;
  deploymentVersion: string | null;
  authSecretConfigured: boolean;
  iccidKeyConfigured: boolean;
  /** Number of allowlisted controls currently paused (0 if unknown). */
  pausedOperationalControlCount?: number;
  /** True when TRANSACTION_MAINTENANCE is paused. */
  transactionsMaintenancePaused?: boolean;
  /** Payment card integration status — drives PAYMENT_NOT_IMPLEMENTED warning. */
  paymentIntegrationStatus?: HealthStatus;
};

export function buildOperationsWarnings(input: OpsWarningInput): OpsWarning[] {
  const warnings: OpsWarning[] = [];

  if (
    input.databaseStatus === "UNAVAILABLE" ||
    input.databaseStatus === "DEGRADED"
  ) {
    warnings.push({
      code: "DATABASE_UNHEALTHY",
      severity: "critical",
      message: "Database health check is not healthy.",
    });
  }

  if (input.criticalPriorityCount > 0) {
    warnings.push({
      code: "CRITICAL_RECONCILIATION",
      severity: "critical",
      message: "CRITICAL-priority reconciliation cases exist.",
      href: "/admin/reconciliation?filter=escalated",
    });
  }

  if (input.highPriorityCount > 0) {
    warnings.push({
      code: "HIGH_RECONCILIATION",
      severity: "high",
      message: "HIGH-priority reconciliation cases exist.",
      href: "/admin/reconciliation?filter=escalated",
    });
  }

  if (input.providerUncertainCount > 0) {
    warnings.push({
      code: "PROVIDER_UNCERTAIN",
      severity: "high",
      message: "Provider-uncertain reconciliation cases exist.",
      href: "/admin/reconciliation?filter=provider_uncertain",
    });
  }

  if (input.refundPendingCount > 0) {
    warnings.push({
      code: "REFUND_PENDING",
      severity: "high",
      message: "Refund-required or refund-pending cases exist.",
      href: "/admin/reconciliation?filter=refund_pending",
    });
  }

  if (input.failedEmailCount > 0) {
    warnings.push({
      code: "EMAIL_FAILURES",
      severity: "high",
      message: "Failed customer email or wallet notification cases exist.",
      href: "/admin/reconciliation?filter=order_email_failed",
    });
  }

  if (!(input.smtpChannelsConfigured ?? input.billingSmtpConfigured)) {
    warnings.push({
      code: "SMTP_NOT_CONFIGURED",
      severity: "high",
      message:
        input.smtpChannelsConfigured === false
          ? "One or more transactional SMTP channels (security, orders, billing, support) are not configured."
          : "Billing SMTP is not configured.",
    });
  }

  if (!input.vesimConfigValid) {
    if (
      input.vesimMode === "production" ||
      input.vesimHostClass === "LIVE_UNCONFIRMED"
    ) {
      warnings.push({
        code: "VESIM_LIVE_UNCONFIRMED",
        severity: "critical",
        message: "VeSIM production/live host is unconfirmed or invalid.",
      });
    } else {
      warnings.push({
        code: "VESIM_INVALID",
        severity: "high",
        message: "VeSIM provider configuration is not valid.",
      });
    }
  }

  const paymentIntegration =
    input.paymentIntegrationStatus ?? "NOT_IMPLEMENTED";
  if (paymentIntegration === "NOT_IMPLEMENTED") {
    warnings.push({
      code: "PAYMENT_NOT_IMPLEMENTED",
      severity: "info",
      message: "Payment gateway is not implemented.",
    });
  } else if (
    paymentIntegration === "NOT_CONFIGURED" ||
    paymentIntegration === "UNAVAILABLE" ||
    paymentIntegration === "UNKNOWN"
  ) {
    warnings.push({
      code: "PAYMENT_NOT_IMPLEMENTED",
      severity: "info",
      message:
        "Payment gateway integration is not enabled or not fully configured.",
    });
  }

  if (!input.guestCheckoutEnabled) {
    warnings.push({
      code: "GUEST_CHECKOUT_DISABLED",
      severity: "info",
      message:
        "Guest checkout is disabled (admin toggle or env kill switch). Guests must sign in.",
    });
  }

  if (input.transactionsMaintenancePaused) {
    warnings.push({
      code: "TRANSACTIONS_PAUSED",
      severity: "critical",
      message:
        "All new purchase/assignment transactions are paused (TRANSACTION_MAINTENANCE).",
    });
  } else if (
    typeof input.pausedOperationalControlCount === "number" &&
    input.pausedOperationalControlCount > 0
  ) {
    warnings.push({
      code: "OPERATIONAL_CONTROL_PAUSED",
      severity: "high",
      message: `${input.pausedOperationalControlCount} operational control(s) are paused for new transactions.`,
    });
  }

  if (!input.deploymentVersion) {
    warnings.push({
      code: "DEPLOYMENT_VERSION_UNAVAILABLE",
      severity: "info",
      message: "Deployment version identifier is unavailable.",
    });
  }

  if (!input.authSecretConfigured) {
    warnings.push({
      code: "AUTH_SECRET_MISSING",
      severity: "critical",
      message: "AUTH_SECRET is not configured.",
    });
  }

  if (!input.iccidKeyConfigured) {
    warnings.push({
      code: "ICCID_KEY_MISSING",
      severity: "critical",
      message: "ICCID encryption key is not configured.",
    });
  }

  return warnings;
}

export function yesNo(value: boolean): "yes" | "no" {
  return value ? "yes" : "no";
}

export function smtpReadinessStatus(configured: boolean | null): HealthStatus {
  if (configured === null) return "UNKNOWN";
  return configured ? "HEALTHY" : "NOT_CONFIGURED";
}

/** All four transactional channels: HEALTHY / DEGRADED / NOT_CONFIGURED. */
export function smtpChannelsReadinessStatus(
  configuredCount: number,
  totalCount: number
): HealthStatus {
  if (!Number.isFinite(configuredCount) || !Number.isFinite(totalCount) || totalCount <= 0) {
    return "UNKNOWN";
  }
  if (configuredCount >= totalCount) return "HEALTHY";
  if (configuredCount <= 0) return "NOT_CONFIGURED";
  return "DEGRADED";
}

/**
 * Webhook verification readiness. Status reflects secret presence only —
 * never enables checkout and never returns the secret value.
 */
export function paymentWebhookVerificationStatus(
  webhookSecretConfigured: boolean
): HealthStatus {
  return webhookSecretConfigured ? "HEALTHY" : "NOT_CONFIGURED";
}

export type PaymentGatewayCardInput = {
  /** PAYMENT_GATEWAY_ENABLED exact "true". */
  gatewayEnabled?: boolean;
  /** Parsed PAYMENT_GATEWAY_PROVIDER (empty → SIMPAISA). */
  provider?: "SIMPAISA" | "SAFEPAY" | null;
  /** Simpaisa API credentials validate (env / merchant / base URL). */
  simpaisaCredentialsConfigured?: boolean;
  /** Active provider webhook secret present (Simpaisa or Safepay). */
  webhookSecretConfigured?: boolean;
  /**
   * Webhook + inquiry reconciliation handlers available for the active
   * provider (code-path presence; not a live probe).
   */
  reconciliationHandlersPresent?: boolean;
};

export type PaymentGatewayCardDefaults = {
  integrationStatus: HealthStatus;
  productionCredentials: HealthStatus;
  webhookVerification: HealthStatus;
  paymentReconciliation: HealthStatus;
  /** Overridden by Operations health with the live GuestCheckoutConfig status. */
  guestCheckout: "DISABLED" | "ENABLED";
};

/**
 * Payment gateway readiness card values (pure / offline-QA safe).
 * Callers supply env-derived booleans — never secret values.
 *
 * `/admin/operations` mapping (Simpaisa production):
 * - INTEGRATION → HEALTHY when PAYMENT_GATEWAY_ENABLED=true AND
 *   PAYMENT_GATEWAY_PROVIDER parses as SIMPAISA|SAFEPAY
 * - PRODUCTION CREDENTIALS → HEALTHY when Simpaisa env validates
 *   (SIMPAISA_ENVIRONMENT, SIMPAISA_API_BASE_URL, SIMPAISA_MERCHANT_ID)
 * - WEBHOOK VERIFICATION → HEALTHY when the active provider webhook secret
 *   is non-empty (SIMPAISA_WEBHOOK_SECRET or SAFEPAY_WEBHOOK_SECRET)
 * - PAYMENT RECONCILIATION → HEALTHY when provider is SIMPAISA|SAFEPAY
 *   (code-path presence; not a live probe)
 *
 * Optional: SIMPAISA_OUTBOUND_PROXY_URL (egress). VPS IP 189.31.42.127
 * (or proxy egress) must be allowlisted with Simpaisa — not checked here.
 */
export function paymentGatewayCardDefaults(
  input?: PaymentGatewayCardInput
): PaymentGatewayCardDefaults {
  const enabled = Boolean(input?.gatewayEnabled);
  const provider = input?.provider ?? null;
  const credentialsOk = Boolean(input?.simpaisaCredentialsConfigured);
  const webhookOk = Boolean(input?.webhookSecretConfigured);
  const reconOk = Boolean(input?.reconciliationHandlersPresent);

  let integrationStatus: HealthStatus = "NOT_CONFIGURED";
  if (enabled && provider === "SIMPAISA") {
    integrationStatus = "HEALTHY";
  } else if (enabled && provider === "SAFEPAY") {
    integrationStatus = "HEALTHY";
  } else if (!enabled) {
    integrationStatus = "NOT_CONFIGURED";
  } else {
    integrationStatus = "NOT_CONFIGURED";
  }

  return {
    integrationStatus,
    productionCredentials: credentialsOk ? "HEALTHY" : "NOT_CONFIGURED",
    webhookVerification: paymentWebhookVerificationStatus(webhookOk),
    paymentReconciliation: reconOk ? "HEALTHY" : "NOT_CONFIGURED",
    guestCheckout: "DISABLED",
  };
}

/** Crash-safe card values when env inspection throws. */
export function paymentGatewayCardUnknownFallback(): PaymentGatewayCardDefaults {
  return {
    integrationStatus: "UNKNOWN",
    productionCredentials: "UNKNOWN",
    webhookVerification: "UNKNOWN",
    paymentReconciliation: "UNKNOWN",
    guestCheckout: "DISABLED",
  };
}

/**
 * Build payment card defaults from a resolver. Never throws — returns UNKNOWN
 * statuses if input resolution or mapping fails.
 */
export function safePaymentGatewayCardDefaults(
  resolveInput?: () => PaymentGatewayCardInput
): PaymentGatewayCardDefaults {
  try {
    return paymentGatewayCardDefaults(resolveInput?.());
  } catch {
    return paymentGatewayCardUnknownFallback();
  }
}
