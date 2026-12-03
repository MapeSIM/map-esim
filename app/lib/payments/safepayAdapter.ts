import "server-only";

import type { PaymentGatewayAdapter } from "@/app/lib/payments/adapter";
import {
  logSafepayConfigFailure,
  resolveSafepayAdapterConfig,
  resolveSafepayWebhookConfig,
  type SafepayValidatedConfig,
} from "@/app/lib/payments/safepayConfig";
import { assertSafePaymentReturnPath } from "@/app/lib/payments/safepayCheckoutUrls";
import {
  SafepayHttpClient,
  SafepayHttpError,
} from "@/app/lib/payments/safepayHttp";
import {
  normalizeSafepayHeader,
  verifySafepayCardWebhookSignature,
} from "@/app/lib/payments/safepayWebhookCrypto";
import { parseSafepayCardWebhookEvent } from "@/app/lib/payments/safepayWebhookParse";
import type {
  CreateCheckoutSessionInput,
  CreateCheckoutSessionResult,
  FetchPaymentStatusInput,
  NormalizedPaymentEvent,
  NormalizedPaymentStatus,
  RequestRefundInput,
  RequestRefundResult,
  WebhookVerificationInput,
  WebhookVerificationResult,
} from "@/app/lib/payments/types";
import {
  RETAIL_SITE_ORIGIN,
  resolveConfiguredPublicOrigin,
} from "@/app/lib/domain/appDomain";

const PUBLIC_UNAVAILABLE =
  "Payment gateway is not available yet. Please try again after payment provider setup is complete.";
const PUBLIC_MISCONFIGURED =
  "Payment gateway configuration is incomplete. Please try again later.";

function absoluteAppUrl(relativePath: string): string {
  const raw =
    process.env.APP_BASE_URL ||
    process.env.AUTH_URL ||
    process.env.NEXTAUTH_URL ||
    "";
  // Production rejects localhost:300x binds and forces https://mapesim.com fallback.
  const base = resolveConfiguredPublicOrigin(
    raw,
    RETAIL_SITE_ORIGIN
  ).replace(/\/$/, "");
  if (!base.startsWith("https://") && !base.startsWith("http://")) {
    throw new SafepayHttpError(
      "INVALID_REQUEST",
      "Application base URL is not configured."
    );
  }
  const path = assertSafePaymentReturnPath(relativePath);
  return `${base}${path}`;
}

function validateCheckoutInput(
  input: CreateCheckoutSessionInput
): string | null {
  if (
    !Number.isInteger(input.chargeAmountMinor) ||
    input.chargeAmountMinor <= 0
  ) {
    return "Invalid charge amount.";
  }
  if (!/^[A-Za-z]{3}$/.test(input.chargeCurrency.trim())) {
    return "Invalid charge currency.";
  }
  if (
    !input.checkoutIdempotencyKey.trim() ||
    input.checkoutIdempotencyKey.length > 128
  ) {
    return "Invalid checkout key.";
  }
  if (!input.customerUserId.trim() || input.customerUserId.length > 64) {
    return "Invalid customer.";
  }

  if (input.purpose === "WALLET_TOPUP") {
    if (!input.localTopupId.trim() || input.localTopupId.length > 64) {
      return "Invalid top-up reference.";
    }
  } else if (input.purpose === "ESIM_PURCHASE") {
    if (
      !input.paymentAttemptId.trim() ||
      input.paymentAttemptId.length > 64 ||
      !input.purchaseId.trim() ||
      input.purchaseId.length > 64
    ) {
      return "Invalid purchase payment reference.";
    }
  } else {
    return "Unsupported checkout purpose.";
  }

  try {
    assertSafePaymentReturnPath(input.returnPath);
    assertSafePaymentReturnPath(input.cancelPath);
  } catch {
    return "Invalid return path.";
  }

  return null;
}

function createSafepayAdapter(
  config: SafepayValidatedConfig
): PaymentGatewayAdapter {
  const client = new SafepayHttpClient(config);

  return {
    provider: "SAFEPAY",
    enabled: true,

    async createCheckoutSession(
      input: CreateCheckoutSessionInput
    ): Promise<CreateCheckoutSessionResult> {
      const invalid = validateCheckoutInput(input);
      if (invalid) {
        return { ok: false, code: "INVALID_REQUEST", message: invalid };
      }

      try {
        const session = await client.createPaymentSession({
          chargeAmountMinor: input.chargeAmountMinor,
          chargeCurrency: input.chargeCurrency.trim().toUpperCase(),
          purpose: input.purpose,
          checkoutIdempotencyKey: input.checkoutIdempotencyKey,
          localTopupId:
            input.purpose === "WALLET_TOPUP" ? input.localTopupId : undefined,
          paymentAttemptId:
            input.purpose === "ESIM_PURCHASE"
              ? input.paymentAttemptId
              : undefined,
          purchaseId:
            input.purpose === "ESIM_PURCHASE" ? input.purchaseId : undefined,
          customerEmail:
            input.purpose === "ESIM_PURCHASE" ? input.customerEmail : undefined,
          metadata:
            input.purpose === "ESIM_PURCHASE" ? input.metadata : undefined,
        });

        const passport = await client.createPassportToken();
        const checkoutUrl = client.buildHostedCheckoutUrl({
          trackerToken: session.trackerToken,
          passportToken: passport.token,
          redirectUrl: absoluteAppUrl(input.returnPath),
          cancelUrl: absoluteAppUrl(input.cancelPath),
        });

        return {
          ok: true,
          provider: "SAFEPAY",
          checkoutUrl,
          providerPaymentRef: session.trackerToken,
          chargeCurrency: session.quoteCurrency,
          chargeAmountMinor: session.quoteAmountMinor,
          fxRateSnapshot: session.conversionRate,
          expiresAt: session.expiresAt,
        };
      } catch (error) {
        if (error instanceof SafepayHttpError) {
          return {
            ok: false,
            code:
              error.code === "INVALID_REQUEST"
                ? "INVALID_REQUEST"
                : "UNAVAILABLE",
            message: error.message,
          };
        }
        console.error("safepay_adapter", "CREATE_CHECKOUT_FAILED");
        return {
          ok: false,
          code: "UNAVAILABLE",
          message: PUBLIC_UNAVAILABLE,
        };
      }
    },

    async verifyWebhookSignature(
      input: WebhookVerificationInput
    ): Promise<WebhookVerificationResult> {
      const webhook = resolveSafepayWebhookConfig();
      if (!webhook.ok) {
        logSafepayConfigFailure(webhook.code);
        return { ok: false, code: "MISCONFIGURED" };
      }

      const signature = normalizeSafepayHeader(
        input.headers["x-sfpy-signature"] ??
          input.headers["X-SFPY-SIGNATURE"]
      );
      if (!signature || typeof input.rawBody !== "string") {
        return { ok: false, code: "INVALID_SIGNATURE" };
      }

      const ok = verifySafepayCardWebhookSignature({
        rawBody: input.rawBody,
        signatureHeader: signature,
        webhookSecret: webhook.config.webhookSecret,
      });
      return ok
        ? { ok: true }
        : { ok: false, code: "INVALID_SIGNATURE" };
    },

    async parseWebhookEvent(
      input: WebhookVerificationInput
    ): Promise<NormalizedPaymentEvent | null> {
      const verified = await this.verifyWebhookSignature(input);
      if (!verified.ok) return null;
      try {
        return parseSafepayCardWebhookEvent({
          rawBody: input.rawBody,
          headers: input.headers,
        });
      } catch {
        console.error("safepay_adapter", "PARSE_WEBHOOK_FAILED");
        return null;
      }
    },

    async fetchPaymentStatus(
      input: FetchPaymentStatusInput
    ): Promise<NormalizedPaymentStatus | null> {
      try {
        const result = await client.fetchTrackerStatus(input.providerPaymentRef);
        return result.status;
      } catch {
        return null;
      }
    },

    async requestRefund(
      input: RequestRefundInput
    ): Promise<RequestRefundResult> {
      void input;
      return { ok: false, code: "UNSUPPORTED" };
    },
  };
}

/**
 * Build a Safepay adapter when config is valid.
 * Returns null when disabled/misconfigured (caller should use disabled adapter).
 */
export function tryCreateSafepayAdapter(
  env: NodeJS.ProcessEnv = process.env
):
  | { ok: true; adapter: PaymentGatewayAdapter }
  | { ok: false; code: "GATEWAY_DISABLED" | "MISCONFIGURED"; message: string } {
  const resolved = resolveSafepayAdapterConfig(env);
  if (!resolved.ok) {
    if (resolved.code === "GATEWAY_DISABLED") {
      return {
        ok: false,
        code: "GATEWAY_DISABLED",
        message: PUBLIC_UNAVAILABLE,
      };
    }
    logSafepayConfigFailure(resolved.code);
    return {
      ok: false,
      code: "MISCONFIGURED",
      message: PUBLIC_MISCONFIGURED,
    };
  }
  return { ok: true, adapter: createSafepayAdapter(resolved.config) };
}

/**
 * Rebuild Hosted Checkout URL for an existing tracker (new passport only).
 * Does not create a payment session/tracker. Never logs tokens or full URL.
 */
export async function resumeSafepayHostedCheckout(input: {
  trackerToken: string;
  returnPath: string;
  cancelPath: string;
}): Promise<
  | { ok: true; checkoutUrl: string }
  | {
      ok: false;
      code: "GATEWAY_UNAVAILABLE" | "INVALID_REQUEST" | "MISCONFIGURED";
      message: string;
    }
> {
  const trackerToken = input.trackerToken.trim();
  if (!trackerToken || trackerToken.length > 190) {
    return {
      ok: false,
      code: "INVALID_REQUEST",
      message: "Invalid payment reference.",
    };
  }

  let returnPath: string;
  let cancelPath: string;
  try {
    returnPath = assertSafePaymentReturnPath(input.returnPath);
    cancelPath = assertSafePaymentReturnPath(input.cancelPath);
  } catch {
    return {
      ok: false,
      code: "INVALID_REQUEST",
      message: "Invalid return path.",
    };
  }

  const resolved = resolveSafepayAdapterConfig();
  if (!resolved.ok) {
    if (resolved.code === "GATEWAY_DISABLED") {
      return { ok: false, code: "GATEWAY_UNAVAILABLE", message: PUBLIC_UNAVAILABLE };
    }
    logSafepayConfigFailure(resolved.code);
    return { ok: false, code: "MISCONFIGURED", message: PUBLIC_MISCONFIGURED };
  }

  try {
    const client = new SafepayHttpClient(resolved.config);
    const passport = await client.createPassportToken();
    const checkoutUrl = client.buildHostedCheckoutUrl({
      trackerToken,
      passportToken: passport.token,
      redirectUrl: absoluteAppUrl(returnPath),
      cancelUrl: absoluteAppUrl(cancelPath),
    });
    return { ok: true, checkoutUrl };
  } catch (error) {
    if (error instanceof SafepayHttpError) {
      return {
        ok: false,
        code:
          error.code === "INVALID_REQUEST"
            ? "INVALID_REQUEST"
            : "GATEWAY_UNAVAILABLE",
        message: error.message,
      };
    }
    console.error("safepay_adapter", "RESUME_CHECKOUT_FAILED");
    return { ok: false, code: "GATEWAY_UNAVAILABLE", message: PUBLIC_UNAVAILABLE };
  }
}
