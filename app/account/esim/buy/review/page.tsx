import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import AbandonedCheckoutNonConfirmablePanel from "@/app/components/account/AbandonedCheckoutNonConfirmablePanel";
import AbandonedCheckoutReviewGuidanceBanner from "@/app/components/account/AbandonedCheckoutReviewGuidanceBanner";
import WalletPurchaseConfirmForm from "@/app/components/account/WalletPurchaseConfirmForm";
import AddDataCheckoutBanner from "@/app/components/orders/AddDataCheckoutBanner";
import { buildWalletBuyReviewReturnPath } from "@/app/lib/auth/redirects";
import { requireRole } from "@/app/lib/auth/session";
import { parseAddDataSourceOrderId } from "@/app/lib/esim/addDataPurchaseLabelShared";
import { parseAddDataCheckoutBannerParam } from "@/app/lib/esim/addDataCheckoutBannerShared";
import {
  resolveAbandonedCheckoutNonConfirmableGuidance,
  resolveAbandonedCheckoutReviewGuidance,
} from "@/app/lib/esim/customerPurchaseStatusMessaging";
import { getWalletPurchaseReview } from "@/app/lib/esim/walletPurchaseRead";
import { getSimpaisaWalletOperatorConfig } from "@/app/lib/payments/simpaisaWalletOperatorConfig";
import { resolveCheckoutBackHref } from "@/app/lib/plans/checkoutBackHref";
import { getWhatsAppCheckoutPhoneDigits } from "@/app/lib/support/whatsappSupport";
import { WalletEsimPurchaseStatus } from "@prisma/client";
import { prisma as db } from "@/app/lib/db";
import { getPublicManualPaymentConfig } from "@/app/lib/payments/manualPaymentConfig";

export const dynamic = "force-dynamic";

function parsePurchaseId(raw: string | undefined): string | null {
  const id = (raw ?? "").trim();
  if (!id || id.length > 64) return null;
  if (!/^[A-Za-z0-9_-]+$/.test(id)) return null;
  return id;
}

export default async function AccountWalletBuyReviewPage({
  searchParams,
}: {
  searchParams: Promise<{ purchase?: string; addDataBanner?: string }>;
}) {
  const query = await searchParams;
  const purchaseId = parsePurchaseId(query.purchase);
  const user = await requireRole(
    "CUSTOMER",
    buildWalletBuyReviewReturnPath(purchaseId)
  );
  if (!purchaseId) notFound();

  let review: Awaited<ReturnType<typeof getWalletPurchaseReview>>;
  try {
    review = await getWalletPurchaseReview(user.id, purchaseId);
  } catch {
    return (
      <div className="space-y-6">
        <Link
          href="/account/esim/buy"
          className="text-sm font-semibold text-[var(--accent-strong)] underline-offset-2 hover:underline"
        >
          ← Back to package selection
        </Link>
        <div
          className="rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] px-5 py-8"
          role="status"
        >
          <p className="text-sm font-medium text-[var(--heading)]">
            Purchase details are temporarily unavailable. Please try again shortly.
          </p>
          <Link
            href="/account/esim/buy"
            className="mt-4 inline-flex h-11 items-center justify-center rounded-[14px] bg-[var(--accent)] px-5 text-sm font-semibold text-[var(--accent-ink)] transition hover:bg-[var(--accent-strong)]"
          >
            Start a new purchase
          </Link>
        </div>
      </div>
    );
  }

  if (!review) notFound();

  if (review.status === WalletEsimPurchaseStatus.COMPLETED) {
    redirect(`/account/esim/buy/success?purchase=${encodeURIComponent(review.purchaseId)}`);
  }
  if (review.status === WalletEsimPurchaseStatus.FAILED_REFUNDED) {
    redirect(`/account/esim/buy/failed?purchase=${encodeURIComponent(review.purchaseId)}`);
  }
  if (
    review.status === WalletEsimPurchaseStatus.RECONCILIATION_REQUIRED ||
    review.status === WalletEsimPurchaseStatus.PROVIDER_PENDING ||
    review.status === WalletEsimPurchaseStatus.FUNDS_RESERVED ||
    review.status === WalletEsimPurchaseStatus.FUNDED
  ) {
    redirect(
      `/account/esim/buy/review-needed?purchase=${encodeURIComponent(review.purchaseId)}`
    );
  }

  if (!review.canConfirm) {
    const nonConfirmable = resolveAbandonedCheckoutNonConfirmableGuidance(
      review.status
    );
    return (
      <div className="space-y-6">
        <Link
          href="/account/esim/buy"
          className="text-sm font-semibold text-[var(--accent-strong)] underline-offset-2 hover:underline"
        >
          ← Back to package selection
        </Link>
        <AbandonedCheckoutNonConfirmablePanel guidance={nonConfirmable} />
      </div>
    );
  }

  const guidance = resolveAbandonedCheckoutReviewGuidance({
    status: review.status,
    updatedAt: review.updatedAt,
    pendingGatewayAttemptId: review.pendingGatewayAttemptId,
  });

  const back = resolveCheckoutBackHref({
    destinationCode: review.destinationCode,
    destinationName: review.destinationName,
  });

  const safepayConfigRow = await db.safepayConfig.findUnique({
    where: { id: "default" },
  });
  const safepayEnabled = safepayConfigRow ? safepayConfigRow.enabled : false;

  const [simpaisaOperators, whatsappCheckoutPhone, manualConfig] =
    await Promise.all([
      getSimpaisaWalletOperatorConfig(),
      getWhatsAppCheckoutPhoneDigits(),
      getPublicManualPaymentConfig(),
    ]);

  const bannerFromQuery = parseAddDataCheckoutBannerParam(query.addDataBanner);
  const isAddDataTopUp = Boolean(
    parseAddDataSourceOrderId(review.idempotencyKey)
  );
  const addDataBanner =
    bannerFromQuery === "expired"
      ? ("expired" as const)
      : isAddDataTopUp || bannerFromQuery === "topup"
        ? ("topup" as const)
        : null;

  return (
    <div className="min-w-0 space-y-8 overflow-x-hidden pb-28">
      <div className="min-w-0">
        <Link
          href={back.href}
          className="text-sm font-semibold text-[var(--accent-strong)] underline-offset-2 hover:underline outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-strong)]"
        >
          {back.label}
        </Link>
        <h1 className="mt-4 text-2xl font-bold tracking-tight text-[var(--heading)] sm:text-3xl">Checkout</h1>
        <p className="mt-2 max-w-2xl text-sm text-[var(--text-muted)] sm:text-[15px]">
          {addDataBanner === "topup"
            ? "Review your ICCID top-up and choose how to fund this purchase. Data is added to your existing eSIM."
            : addDataBanner === "expired"
              ? "Review your plan and choose how to fund this purchase. Because the source eSIM expired, checkout issues a new eSIM."
              : "Review your plan and choose how to fund this purchase."}
        </p>
      </div>

      {addDataBanner ? (
        <AddDataCheckoutBanner
          variant={addDataBanner}
          iccidLast4={review.addDataTopUpIccidLast4}
        />
      ) : null}

      {guidance ? (
        <AbandonedCheckoutReviewGuidanceBanner guidance={guidance} />
      ) : null}

      <WalletPurchaseConfirmForm
        key={review.purchaseId}
        review={review}
        enabledSimpaisaOperatorIds={simpaisaOperators.enabledOperatorIds}
        whatsappCheckoutPhone={whatsappCheckoutPhone}
        safepayEnabled={safepayEnabled}
        manualConfig={manualConfig}
      />
    </div>
  );
}