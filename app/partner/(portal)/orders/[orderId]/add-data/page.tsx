import Link from "next/link";
import { notFound } from "next/navigation";
import AddDataCheckoutBanner from "@/app/components/orders/AddDataCheckoutBanner";
import PartnerAddDataForm from "@/app/components/partner/PartnerAddDataForm";
import { requireRole } from "@/app/lib/auth/session";
import { normalizeIccidLast4ForBanner } from "@/app/lib/esim/addDataCheckoutBannerShared";
import { humanizeAddDataBlockedReason } from "@/app/lib/esim/addDataPurchaseLabelShared";
import { getPartnerOwnedOrderDetail } from "@/app/lib/partner/partnerOrders";

export const dynamic = "force-dynamic";

/**
 * Partner Add More Data review — charges Partner wallet via the existing
 * discount buy pipeline. Browser sends local orderId only.
 * Partner path is active ICCID top-up only (no expired → new-eSIM branch).
 */
export default async function PartnerOrderAddDataPage({
  params,
}: {
  params: Promise<{ orderId: string }>;
}) {
  const { orderId } = await params;
  const user = await requireRole("PARTNER");

  let detail: Awaited<ReturnType<typeof getPartnerOwnedOrderDetail>>;
  try {
    detail = await getPartnerOwnedOrderDetail(user.id, orderId);
  } catch {
    detail = null;
  }

  if (!detail) {
    notFound();
  }

  const backHref = `/partner/orders/${encodeURIComponent(detail.orderId)}`;
  const iccidLast4 = normalizeIccidLast4ForBanner(detail.iccid);

  return (
    <div className="space-y-6">
      <div>
        <Link
          href={backHref}
          className="text-sm font-semibold text-[var(--accent-strong)] underline-offset-2 hover:underline outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-strong)]"
        >
          ← Back to eSIM details
        </Link>
        <h1 className="mt-4 text-2xl font-bold tracking-tight">Add More Data</h1>
        <p className="mt-2 text-sm text-[var(--text-muted)]">
          {detail.destination} · Ref {detail.shortReference}
        </p>
      </div>

      {detail.addDataEligible ? (
        <AddDataCheckoutBanner variant="topup" iccidLast4={iccidLast4} />
      ) : null}

      <section
        className="rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] px-4 py-5 sm:px-5"
        role="status"
      >
        {detail.addDataEligible ? (
          <>
            <p className="text-sm font-semibold text-[var(--heading)]">
              Top up this eSIM (same ICCID)
            </p>
            <p className="mt-2 text-sm text-[var(--text-muted)]">
              Same package will be charged from your Partner balance. This is an
              ICCID top-up — data is added to this eSIM and a new eSIM is not
              created.
            </p>
            <p className="mt-2 text-sm text-[var(--text-muted)]">
              Plan:{" "}
              <span className="font-semibold text-[var(--heading)]">
                {detail.planName}
              </span>
              {" · "}
              Partner price{" "}
              <span className="font-semibold tabular-nums text-[var(--heading)]">
                {detail.partnerDebitLabel}
              </span>
            </p>
            <div className="mt-4">
              <PartnerAddDataForm orderId={detail.orderId} />
            </div>
          </>
        ) : (
          <>
            <p className="text-sm font-semibold text-[var(--heading)]">
              Add More Data is not available for this eSIM
            </p>
            <p className="mt-2 text-sm text-[var(--text-muted)]">
              {humanizeAddDataBlockedReason(detail.addDataBlockedReason)}
            </p>
          </>
        )}
        <Link
          href={backHref}
          className="mt-4 inline-flex h-11 items-center justify-center rounded-2xl border border-[var(--border-strong)] bg-[var(--surface)] px-4 text-sm font-semibold text-[var(--heading)] transition hover:border-[var(--border-hover)]"
        >
          Return to details
        </Link>
      </section>
    </div>
  );
}
