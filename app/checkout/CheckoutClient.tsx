"use client";

import Link from "next/link";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useCurrency } from "@/app/components/currency/CurrencyProvider";
import { CheckoutTrustPanel } from "@/app/components/account/CheckoutTrustPanel";
import { CheckoutCompatibilityCheck } from "@/app/components/account/CheckoutCompatibilityModal";
import { ManualPaymentDetailsBox } from "@/app/components/account/ManualPaymentDetailsBox";
import SimpaisaWalletFields from "@/app/components/account/SimpaisaWalletFields";
import { filterSimpaisaMobileWalletMethods } from "@/app/components/account/simpaisaWalletMethodPresentation";
import type { PublicManualPaymentConfig } from "@/app/lib/payments/manualPaymentConfigShared";
import { writeHomeEsimUsageLookup } from "@/app/lib/esim/homeUsageLookupShared";

type GuestPaymentMethod = "mobile_wallet" | "safepay" | "manual";

type VerifiedOffer = {
  offerId: string;
  name: string;
  countryCode: string | null;
  countryName: string | null;
  dataFormatted: string;
  durationDays: number | null;
  priceUSD: number;
  currency: string;
  dataUnlimited?: boolean;
  fairUseHint?: string | null;
  fairUsePolicy?: string | null;
};

type CheckoutResponse = {
  success?: boolean;
  orderId?: string;
  accessToken?: string;
  paymentUrl?: string;
  error?: string;
  message?: string;
  replayed?: boolean;
  emailDelivery?: string;
  customerEmail?: string;
};

type ManualSettings = PublicManualPaymentConfig;

const ACCOUNT_BUY_CALLBACK = encodeURIComponent("/account/esim/buy");
const SIGN_IN_HREF = `/signin?callbackUrl=${ACCOUNT_BUY_CALLBACK}`;
const SIGN_UP_HREF = `/signup?callbackUrl=${ACCOUNT_BUY_CALLBACK}`;

const GUEST_CHECKOUT_SIGN_IN_MESSAGE =
  "Guest checkout is currently unavailable. Please sign in or create an account to complete this purchase.";

function GuestSignInPrompt({ className }: { className?: string }) {
  return (
    <div
      className={
        className ??
        "rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-2)] p-4 sm:p-5"
      }
      role="status"
    >
      <p className="text-sm font-semibold text-[var(--heading)]">
        Sign in to complete checkout
      </p>
      <p className="mt-1 text-sm text-[var(--text-muted)]">
        You can review this plan and payment options below. Completing a
        purchase requires a signed-in account while guest checkout is off.
      </p>
      <div className="mt-4 flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
        <Link
          href={SIGN_IN_HREF}
          className="inline-flex min-h-11 items-center justify-center rounded-2xl bg-[var(--accent-strong)] px-5 text-sm font-bold text-[var(--accent-ink)] transition hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-strong)]/60"
        >
          Sign in
        </Link>
        <Link
          href={SIGN_UP_HREF}
          className="inline-flex min-h-11 items-center justify-center rounded-2xl border border-[var(--border-strong)] bg-[var(--surface)] px-5 text-sm font-bold text-[var(--heading)] transition hover:bg-[var(--surface-2)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-strong)]/60"
        >
          Create account
        </Link>
      </div>
    </div>
  );
}

function CheckoutContent({
  guestCheckoutEnabled,
  enabledSimpaisaOperatorIds,
}: {
  guestCheckoutEnabled: boolean;
  enabledSimpaisaOperatorIds: readonly string[];
}) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { formatPrice } = useCurrency();

  const offerId =
    searchParams.get("offerId")?.trim() ||
    searchParams.get("offer")?.trim() ||
    "";
  const countryHint = searchParams.get("country")?.trim() || "";

  const mobileWalletMethods = useMemo(
    () => filterSimpaisaMobileWalletMethods(enabledSimpaisaOperatorIds),
    [enabledSimpaisaOperatorIds]
  );
  const mobileWalletAvailable = mobileWalletMethods.length > 0;

  const [offer, setOffer] = useState<VerifiedOffer | null>(null);
  const [customerEmail, setCustomerEmail] = useState("");
  const [loading, setLoading] = useState(true);
  const [payLoading, setPayLoading] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [message, setMessage] = useState("");

  // Guest Safepay / Simpaisa hosted checkout require a signed-in account.
  // Manual transfer stays guest-capable when admin-enabled.
  const [paymentMethod, setPaymentMethod] = useState<GuestPaymentMethod>(
    mobileWalletAvailable ? "mobile_wallet" : "manual"
  );
  const [manualSettings, setManualSettings] = useState<ManualSettings | null>(null);
  const [senderName, setSenderName] = useState("");
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [simpaisaFieldsReady, setSimpaisaFieldsReady] = useState(false);

  const idempotencyKeyRef = useRef<string>("");
  const submitLockRef = useRef(false);

  useEffect(() => {
    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current =
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `checkout-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function loadData() {
      setLoading(true);
      setMessage("");
      setUnavailable(false);
      setOffer(null);

      if (!offerId) {
        if (!cancelled) {
          setUnavailable(true);
          setMessage("Offer ID is missing");
          setLoading(false);
        }
        return;
      }

      try {
        const params = new URLSearchParams({ offerId });
        if (countryHint) {
          params.set("country", countryHint);
        }

        const [offerRes, manualRes] = await Promise.all([
          fetch(`/api/vesim/offer?${params.toString()}`, { cache: "no-store" }),
          fetch(`/api/checkout/manual-payment-config`, { cache: "no-store" }).catch(() => null),
        ]);

        const offerData = await offerRes.json();
        const manualData = manualRes ? await manualRes.json().catch(() => null) : null;

        if (!offerRes.ok || !offerData?.success || !offerData?.offer) {
          if (!cancelled) {
            setUnavailable(true);
            setMessage(offerData?.error || "Plan unavailable");
          }
          return;
        }

        if (!cancelled) {
          setOffer(offerData.offer as VerifiedOffer);
          if (manualData?.success && manualData?.config) {
            const config = manualData.config as PublicManualPaymentConfig;
            setManualSettings(config);
            // Prefer admin-enabled Simpaisa wallets; fall back to manual transfer.
            setPaymentMethod((prev) => {
              if (mobileWalletAvailable) return "mobile_wallet";
              if (config.enabled) return "manual";
              return prev;
            });
          } else if (mobileWalletAvailable) {
            setPaymentMethod("mobile_wallet");
          }
        }
      } catch {
        if (!cancelled) {
          setUnavailable(true);
          setMessage("Unable to verify this plan");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadData();
    return () => {
      cancelled = true;
    };
  }, [offerId, countryHint, mobileWalletAvailable]);

  async function pay() {
    if (!offer || payLoading || submitLockRef.current) {
      return;
    }

    // Keep the checkout UI browsable; only block completion when guest is off.
    if (!guestCheckoutEnabled) {
      setMessage(GUEST_CHECKOUT_SIGN_IN_MESSAGE);
      return;
    }

    const cleanEmail = customerEmail.trim();

    if (!cleanEmail) {
      setMessage("Please enter your email address");
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setMessage("Please enter a valid email address");
      return;
    }

    if (paymentMethod === "mobile_wallet") {
      // Hosted JazzCash/Easypaisa Verify requires durable account checkout.
      setMessage(
        "JazzCash / Easypaisa payment requires a signed-in account. Please sign in and buy this plan from your account, or use manual payment below."
      );
      return;
    }

    if (paymentMethod === "manual" && manualSettings?.enabled) {
      if (!senderName.trim()) {
        setMessage("Please enter the account/sender name used for payment");
        return;
      }
      if (!proofFile) {
        setMessage("Please upload your payment screenshot or slip");
        return;
      }
    }

    setMessage("");
    setPayLoading(true);
    submitLockRef.current = true;

    try {
      if (paymentMethod === "manual" && manualSettings?.enabled) {
        if (!proofFile) {
          throw new Error("Please upload your payment screenshot");
        }

        // 1. Pehle screenshot upload karein
        const formData = new FormData();
        formData.append("file", proofFile);

        const uploadRes = await fetch("/api/upload-payment-proof", {
          method: "POST",
          body: formData,
        });
        const uploadData = await uploadRes.json();

        if (!uploadRes.ok || !uploadData.success) {
          throw new Error(uploadData.error || "Failed to upload payment screenshot");
        }

        const proofUrl = uploadData.fileUrl;

        // 2. Manual payment order submit API call
        const orderRes = await fetch("/api/checkout/manual-payment", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            offerId: offer.offerId,
            customerEmail: cleanEmail,
            senderName,
            proofUrl,
            country: offer.countryCode || countryHint || undefined,
          }),
        });

        const orderData = await orderRes.json();
        if (!orderRes.ok || !orderData.success) {
          throw new Error(orderData.error || "Failed to submit manual payment order");
        }

        const ref =
          typeof orderData.reference === "string" ? orderData.reference : "";
        const guestOrderId =
          typeof orderData.orderId === "string" ? orderData.orderId.trim() : "";
        // Persist for Home Screen usage auto-load (Order ID preferred).
        if (guestOrderId) {
          writeHomeEsimUsageLookup(guestOrderId);
        } else if (ref) {
          writeHomeEsimUsageLookup(ref);
        }
        alert(
          ref
            ? `Payment proof submitted (ref ${ref}). We will verify and email your eSIM shortly.`
            : "Payment proof submitted. We will verify and email your eSIM shortly."
        );
        router.push("/#esim-usage");
        return;
      }

      // Guest Safepay is not supported — durable attempts + authoritative
      // amounts require signed-in account checkout.
      setMessage(
        "Card payment requires a signed-in account. Please sign in and buy this plan from your account, or use manual payment below."
      );
      return;
    } catch (err: any) {
      setMessage(err.message || "Unable to process the order");
      idempotencyKeyRef.current =
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `checkout-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    } finally {
      setPayLoading(false);
      submitLockRef.current = false;
    }
  }

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[var(--page-bg)] text-[var(--heading)]">
        <p className="text-xl">Loading checkout...</p>
      </main>
    );
  }

  if (unavailable || !offer) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center bg-[var(--page-bg)] px-4 text-[var(--heading)] sm:px-6">
        <h1 className="text-center text-2xl font-bold sm:text-4xl">
          Plan unavailable
        </h1>
        <p className="mt-3 max-w-md text-center text-sm text-[var(--text-muted)] sm:text-base">
          {message && message !== "Plan unavailable"
            ? message
            : "This eSIM plan could not be verified. Please choose another plan."}
        </p>
      </main>
    );
  }

  return (
    <main className="min-h-screen overflow-x-hidden bg-[var(--page-bg)] px-4 py-10 pb-28 text-[var(--heading)] sm:px-6 sm:py-16">
      <div className="mx-auto w-full min-w-0 max-w-5xl overflow-x-hidden">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--accent-strong)]">
          MAP eSIM checkout
        </p>
        <h1 className="mt-3 text-2xl font-bold tracking-tight sm:text-4xl">
          Checkout
        </h1>
        <p className="mt-2 max-w-xl text-sm text-[var(--text-muted)] sm:text-base">
          Review your eSIM plan and complete payment
        </p>

        {!guestCheckoutEnabled ? (
          <div className="mt-6">
            <GuestSignInPrompt />
          </div>
        ) : null}

        <div className="mt-8 grid min-w-0 items-start gap-6 overflow-x-hidden lg:grid-cols-[minmax(0,1.2fr)_minmax(18rem,0.8fr)]">
          <div className="min-w-0 space-y-5 overflow-x-hidden">
            <section
              className="min-w-0 overflow-x-hidden rounded-[24px] border border-[var(--border)] bg-[var(--surface)] p-3 sm:p-6"
              aria-labelledby="guest-plan-heading"
            >
              <h2
                id="guest-plan-heading"
                className="text-xs font-semibold uppercase tracking-[0.08em] text-[var(--text-soft)]"
              >
                Plan details
              </h2>
              <h3 className="mt-3 break-words text-xl font-bold sm:text-2xl">
                {offer.countryName || offer.name || "eSIM"}
              </h3>
              <dl className="mt-4 space-y-3 text-sm sm:text-base">
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-[0.08em] text-[var(--text-soft)]">
                    Plan
                  </dt>
                  <dd className="mt-1 font-semibold">{offer.name}</dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-[0.08em] text-[var(--text-soft)]">
                    Data
                  </dt>
                  <dd className="mt-1 font-semibold">{offer.dataFormatted}</dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-[0.08em] text-[var(--text-soft)]">
                    Validity
                  </dt>
                  <dd className="mt-1 font-semibold">
                    {offer.durationDays != null
                      ? `${offer.durationDays} Days`
                      : "—"}
                  </dd>
                </div>
                {offer.fairUseHint || offer.fairUsePolicy ? (
                  <div>
                    <dt className="text-xs font-semibold uppercase tracking-[0.08em] text-[var(--text-soft)]">
                      Fair use
                    </dt>
                    <dd className="mt-1 text-sm leading-relaxed text-[var(--text)]">
                      {offer.fairUsePolicy || offer.fairUseHint}
                    </dd>
                  </div>
                ) : null}
              </dl>
            </section>

            {/* Payment Method Selection — include admin-enabled Simpaisa wallets */}
            {mobileWalletAvailable || manualSettings?.enabled ? (
              <section className="min-w-0 overflow-x-hidden rounded-[24px] border border-[var(--border)] bg-[var(--surface)] p-3 sm:p-6">
                <h2 className="text-xs font-semibold uppercase tracking-[0.08em] text-[var(--text-soft)] mb-3">
                  Select Payment Method
                </h2>
                <div
                  className={`grid min-w-0 gap-3 ${
                    mobileWalletAvailable && manualSettings?.enabled
                      ? "grid-cols-1 sm:grid-cols-3"
                      : "grid-cols-2"
                  }`}
                >
                  {mobileWalletAvailable ? (
                    <button
                      type="button"
                      onClick={() => {
                        setPaymentMethod("mobile_wallet");
                        setMessage("");
                      }}
                      className={`p-3 rounded-xl border text-sm font-semibold transition ${
                        paymentMethod === "mobile_wallet"
                          ? "border-[var(--accent-strong)] bg-[var(--accent-strong)]/10 text-[var(--heading)]"
                          : "border-[var(--border)] text-[var(--text-muted)]"
                      }`}
                    >
                      {mobileWalletMethods.length === 1
                        ? mobileWalletMethods[0]!.label
                        : "JazzCash / Easypaisa"}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => {
                      setPaymentMethod("safepay");
                      setMessage(
                        "Card payment requires a signed-in account. Please sign in from your account checkout, or choose Manual payment."
                      );
                    }}
                    className={`p-3 rounded-xl border text-sm font-semibold transition ${
                      paymentMethod === "safepay"
                        ? "border-[var(--accent-strong)] bg-[var(--accent-strong)]/10 text-[var(--heading)]"
                        : "border-[var(--border)] text-[var(--text-muted)]"
                    }`}
                  >
                    Online Payment (Sign in)
                  </button>
                  {manualSettings?.enabled ? (
                    <button
                      type="button"
                      onClick={() => {
                        setPaymentMethod("manual");
                        setMessage("");
                      }}
                      className={`p-3 rounded-xl border text-sm font-semibold transition ${
                        paymentMethod === "manual"
                          ? "border-[var(--accent-strong)] bg-[var(--accent-strong)]/10 text-[var(--heading)]"
                          : "border-[var(--border)] text-[var(--text-muted)]"
                      }`}
                    >
                      Manual (JazzCash / Bank)
                    </button>
                  ) : null}
                </div>
              </section>
            ) : null}

            {/* Hosted Simpaisa wallets — admin-filtered; guest completes after sign-in */}
            {paymentMethod === "mobile_wallet" && mobileWalletAvailable ? (
              <section className="min-w-0 space-y-3 overflow-x-hidden rounded-[24px] border border-[var(--border)] bg-[var(--surface)] p-3 sm:p-6">
                <h2 className="text-xs font-semibold uppercase tracking-[0.08em] text-[var(--accent-strong)]">
                  Mobile wallet payment
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  Select JazzCash or Easypaisa below. Completing payment requires
                  a signed-in account checkout (same flow as card).
                </p>
                <SimpaisaWalletFields
                  usdCents={Math.max(
                    1,
                    Math.round(Number(offer.priceUSD) * 100)
                  )}
                  enabledOperatorIds={enabledSimpaisaOperatorIds}
                  onValidityChange={setSimpaisaFieldsReady}
                />
                <p className="text-xs text-[var(--text-muted)]">
                  {simpaisaFieldsReady
                    ? "Ready — continue to sign in and pay from your account."
                    : "Choose a wallet and enter your mobile number to continue."}
                </p>
              </section>
            ) : null}

            {/* Manual Payment Details & Upload Box */}
            {paymentMethod === "manual" && manualSettings?.enabled && (
              <section className="min-w-0 space-y-4 overflow-x-hidden rounded-[24px] border border-[var(--border)] bg-[var(--surface)] p-3 sm:p-6">
                <h2 className="text-xs font-semibold uppercase tracking-[0.08em] text-[var(--accent-strong)]">
                  Manual Bank / Wallet Transfer Details
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  Please transfer the exact amount using any of the channels below and upload your payment proof.
                </p>
                <ManualPaymentDetailsBox config={manualSettings} />

                <div className="min-w-0">
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-[0.08em] text-[var(--text-soft)]">
                    Sender Account Name / Mobile Number
                  </label>
                  <input
                    type="text"
                    value={senderName}
                    onChange={(e) => setSenderName(e.target.value)}
                    placeholder="e.g. Muhammad Ali (0312-XXXXXXX)"
                    className="w-full min-w-0 rounded-xl border border-[var(--border-strong)] bg-[var(--page-bg)] px-4 py-3 text-sm outline-none focus:border-[var(--accent-strong)]"
                  />
                </div>

                <div className="min-w-0">
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-[0.08em] text-[var(--text-soft)]">
                    Upload Payment Proof / Screenshot
                  </label>
                  <input
                    type="file"
                    accept="image/*,.pdf"
                    onChange={(e) => setProofFile(e.target.files?.[0] || null)}
                    className="w-full min-w-0 max-w-full text-sm text-[var(--text-muted)] file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-sm file:font-semibold file:bg-[var(--accent-strong)] file:text-[var(--accent-ink)] hover:file:opacity-90 cursor-pointer"
                  />
                </div>

                {/* Sole Submit CTA when Manual Payment is selected (hide aside duplicate). */}
                <button
                  type="button"
                  onClick={pay}
                  disabled={payLoading}
                  aria-busy={payLoading}
                  className="inline-flex min-h-12 w-full items-center justify-center rounded-2xl bg-[var(--accent-strong)] px-4 py-3 font-bold text-[var(--accent-ink)] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {payLoading ? "Submitting Payment Proof..." : "Submit payment"}
                </button>
              </section>
            )}

            <section
              className="min-w-0 overflow-x-hidden rounded-[24px] border border-[var(--border)] bg-[var(--surface)] p-3 sm:p-6"
              aria-labelledby="guest-email-heading"
            >
              <h2
                id="guest-email-heading"
                className="mb-2 text-xs font-semibold uppercase tracking-[0.08em] text-[var(--text-soft)]"
              >
                Customer info
              </h2>
              <label htmlFor="customerEmail" className="mb-2 block font-semibold">
                Customer email
              </label>
              <input
                id="customerEmail"
                type="email"
                value={customerEmail}
                onChange={(event) => setCustomerEmail(event.target.value)}
                placeholder="customer@example.com"
                autoComplete="email"
                disabled={payLoading}
                className="min-h-12 w-full max-w-full rounded-xl border border-[var(--border-strong)] bg-[var(--page-bg)] px-4 py-3 text-[var(--heading)] outline-none focus:border-[var(--accent-strong)] disabled:opacity-60 sm:py-4"
              />
              <p className="mt-2 text-sm text-[var(--text-muted)]">
                eSIM order details will be associated with this email.
              </p>
            </section>
          </div>

          <aside className="min-w-0 space-y-5 overflow-x-hidden lg:sticky lg:top-6">
            <section
              className="min-w-0 overflow-x-hidden rounded-[24px] border border-[var(--border)] bg-[var(--surface)] p-3 sm:p-6"
              aria-labelledby="guest-summary-heading"
            >
              <h2
                id="guest-summary-heading"
                className="text-xs font-semibold uppercase tracking-[0.08em] text-[var(--text-soft)]"
              >
                Order summary
              </h2>
              <p className="mt-4 text-2xl font-bold text-[var(--accent-strong)] sm:text-3xl">
                {formatPrice(offer.priceUSD)}
              </p>
              <p className="mt-2 text-sm text-[var(--text-muted)]">
                {offer.name}
              </p>
            </section>

            {paymentMethod === "manual" && manualSettings?.enabled ? null : (
              <button
                type="button"
                onClick={pay}
                disabled={
                  payLoading ||
                  (paymentMethod === "mobile_wallet" && !simpaisaFieldsReady)
                }
                aria-busy={payLoading}
                className="inline-flex min-h-12 w-full items-center justify-center rounded-2xl bg-[var(--accent-strong)] px-4 py-3 font-bold text-[var(--accent-ink)] disabled:cursor-not-allowed disabled:bg-[var(--accent)]"
              >
                {payLoading
                  ? "Please wait…"
                  : paymentMethod === "mobile_wallet"
                    ? "Continue to sign in"
                    : "Pay with Safepay"}
              </button>
            )}

            <CheckoutCompatibilityCheck />
            <CheckoutTrustPanel />

            {message && (
              <div className="rounded-xl border border-[var(--danger-border)] bg-[var(--danger-bg)] p-4 text-[var(--danger-text)]">
                {message}
                {message === GUEST_CHECKOUT_SIGN_IN_MESSAGE ||
                message.toLowerCase().includes("sign in") ? (
                  <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                    <Link
                      href={SIGN_IN_HREF}
                      className="font-semibold underline underline-offset-2"
                    >
                      Sign in
                    </Link>
                    <Link
                      href={SIGN_UP_HREF}
                      className="font-semibold underline underline-offset-2"
                    >
                      Create account
                    </Link>
                  </div>
                ) : message.toLowerCase().includes("unavailable") ? (
                  <p className="mt-3">
                    <Link
                      href="/contact"
                      className="font-semibold underline underline-offset-2"
                    >
                      Contact support
                    </Link>
                  </p>
                ) : null}
              </div>
            )}
          </aside>
        </div>
      </div>
    </main>
  );
}

export default function CheckoutClient({
  guestCheckoutEnabled,
  enabledSimpaisaOperatorIds = [],
}: {
  guestCheckoutEnabled: boolean;
  /** Admin-enabled Simpaisa operator ids (`100007` / `100008`). */
  enabledSimpaisaOperatorIds?: readonly string[];
}) {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center bg-[var(--page-bg)] text-[var(--heading)]">
          Loading...
        </main>
      }
    >
      <CheckoutContent
        guestCheckoutEnabled={guestCheckoutEnabled}
        enabledSimpaisaOperatorIds={enabledSimpaisaOperatorIds}
      />
    </Suspense>
  );
}