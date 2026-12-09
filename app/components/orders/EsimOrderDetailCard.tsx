"use client";

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Download,
  Plus,
  QrCode,
  RefreshCw,
  Share2,
  X,
} from "lucide-react";
import BrandPendingLabel from "@/app/components/loading/BrandPendingLabel";
import type { ProviderLifecycleCacheView } from "@/app/lib/orders/providerLifecycleShared";
import {
  composeEsimStatusBadgeText,
  dataUsageTone,
  daysLeftBadgeLabel,
  daysLeftFromExpiresAt,
  formatOrderDetailGb,
  formatOrderDetailWhen,
  lifecycleToUsageView,
  remainingPercent,
  resolveIsUnlimitedPlan,
  type EsimOrderDetailUsageView,
} from "@/app/lib/orders/esimOrderDetailDisplay";
import {
  fairUseDisclosureFromPlanLabels,
  fairUseHintFromPlanLabels,
} from "@/app/lib/plans/planOfferPresentation";

export type EsimOrderDetailCardProps = {
  orderId: string;
  /** Visual chrome: inline card (default) or modal shell with X. */
  variant?: "card" | "modal";
  onClose?: () => void;
  title?: string;

  dataPlan: string;
  validityPeriod: string;
  amountPaid: string;
  purchasedAt: string;
  /** Catalog data string — used to detect Unlimited plans before live sync. */
  dataAllowance?: string | null;

  orderStatusLabel?: string | null;
  isRefunded: boolean;
  refundedAtLabel?: string | null;

  /** Cron-synced cache — shown immediately without requiring Update. */
  lifecycle?: ProviderLifecycleCacheView | null;

  /** On-demand carrier sync path. Null hides the Update button. */
  usagePath?: string | null;
  usageEligible?: boolean;
  /** Deep-link / partner: fetch once on mount when eligible. */
  autoRefresh?: boolean;

  viewQrHref?: string | null;
  onViewQr?: () => void;
  /** When true, shows Share QR (uses shareUrl or the current page URL). */
  enableShare?: boolean;
  shareUrl?: string | null;
  shareTitle?: string | null;
  qrDownloadHref?: string | null;
  addDataHref?: string | null;
  raiseIssueHref?: string | null;
  /** Prefer over raiseIssueHref when provided (opens in-app Raise issue modal). */
  onRaiseIssue?: () => void;
  /** Optional status badge / controls next to Raise issue. */
  raiseIssueExtra?: ReactNode;
  /** Admin/partner conditional refund control (button or form trigger). */
  refundAction?: ReactNode;
  /** Extra footer content (e.g. ICCID, admin-only notes). */
  footer?: ReactNode;
  /** Hide the action button bar entirely. */
  hideActions?: boolean;
};

function statusBadgeClass(label: string, isRefunded: boolean): string {
  if (isRefunded || /refund/i.test(label)) {
    return "border-red-500/40 bg-red-500/15 text-red-100";
  }
  if (/expir/i.test(label)) {
    return "border-red-500/40 bg-red-500/15 text-red-100";
  }
  if (/deplet|exhausted|no data/i.test(label)) {
    return "border-amber-400/40 bg-amber-400/15 text-amber-100";
  }
  if (/active/i.test(label)) {
    return "border-[#00F05A]/40 bg-[#00F05A]/12 text-white";
  }
  return "border-[#1E3A5F] bg-[#0A2340] text-white";
}

function statusDotClass(label: string, isRefunded: boolean): string {
  if (isRefunded || /refund|expir/i.test(label)) return "bg-red-400";
  if (/deplet|exhausted|no data/i.test(label)) return "bg-amber-400";
  if (/active/i.test(label)) return "bg-[#00F05A]";
  return "bg-[#00B8E6]";
}

function progressBarClass(
  tone: ReturnType<typeof dataUsageTone>
): string {
  switch (tone) {
    case "depleted":
      return "bg-red-400";
    case "low":
      return "bg-amber-400";
    case "healthy":
      return "bg-[#00F05A]";
    default:
      return "bg-[#00B8E6]";
  }
}

function mapLiveUsage(
  raw: Record<string, unknown>,
  hints?: { dataAllowance?: string | null; dataPlan?: string | null }
): EsimOrderDetailUsageView {
  const num = (v: unknown): number | null =>
    typeof v === "number" && Number.isFinite(v) ? v : null;
  const str = (v: unknown): string | null =>
    typeof v === "string" && v.trim() ? v.trim() : null;
  const bool = (v: unknown): boolean | null =>
    typeof v === "boolean" ? v : null;

  const initialDataGB = num(raw.initialDataGB);
  const remainingDataGB = num(raw.remainingDataGB);
  const isUnlimited = resolveIsUnlimitedPlan({
    isUnlimited: Boolean(raw.isUnlimited || raw.planUnlimited),
    dataAllowance: hints?.dataAllowance,
    dataPlan: hints?.dataPlan,
    initialDataGB,
    remainingDataGB,
    reportsDataAllowance:
      raw.reportsDataAllowance === false ? false : true,
  });
  return {
    statusLabel: String(raw.statusLabel || raw.status || "Unknown"),
    initialDataGB: isUnlimited ? null : initialDataGB,
    remainingDataGB: isUnlimited ? null : remainingDataGB,
    usedDataGB: isUnlimited ? null : num(raw.usedDataGB),
    usagePercent: isUnlimited ? null : num(raw.usagePercent),
    isUnlimited,
    reportsDataAllowance: !isUnlimited && raw.reportsDataAllowance !== false,
    activatedAt: str(raw.activatedAt),
    expiresAt: str(raw.expiresAt),
    daysRemaining: num(raw.daysRemaining),
    isExpired: bool(raw.isExpired),
  };
}

export default function EsimOrderDetailCard({
  orderId,
  variant = "card",
  onClose,
  title = "Order details",
  dataPlan,
  validityPeriod,
  amountPaid,
  purchasedAt,
  dataAllowance = null,
  orderStatusLabel = null,
  isRefunded,
  refundedAtLabel = null,
  lifecycle = null,
  usagePath = null,
  usageEligible = true,
  autoRefresh = false,
  viewQrHref = null,
  onViewQr,
  enableShare = false,
  shareUrl = null,
  shareTitle = null,
  qrDownloadHref = null,
  addDataHref = null,
  raiseIssueHref = null,
  onRaiseIssue,
  raiseIssueExtra = null,
  refundAction = null,
  footer = null,
  hideActions = false,
}: EsimOrderDetailCardProps) {
  const router = useRouter();
  const headingId = useId();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [liveUsage, setLiveUsage] = useState<EsimOrderDetailUsageView | null>(
    null
  );
  const [shareCopied, setShareCopied] = useState(false);

  const cachedUsage = useMemo(
    () => lifecycleToUsageView(lifecycle, dataAllowance, dataPlan),
    [lifecycle, dataAllowance, dataPlan]
  );
  const usage = liveUsage ?? cachedUsage;

  const unlimited = resolveIsUnlimitedPlan({
    isUnlimited: usage?.isUnlimited,
    dataAllowance,
    dataPlan,
    initialDataGB: usage?.initialDataGB,
    remainingDataGB: usage?.remainingDataGB,
    reportsDataAllowance: usage?.reportsDataAllowance,
  });

  const fairUseHint = fairUseHintFromPlanLabels({
    planName: dataPlan,
    dataAllowance,
    isUnlimited: unlimited,
  });
  const fairUseDisclosure = fairUseDisclosureFromPlanLabels({
    planName: dataPlan,
    dataAllowance,
    isUnlimited: unlimited,
  });

  const statusText = composeEsimStatusBadgeText({
    isRefunded,
    orderStatusLabel,
    lifecycle,
    usage: usage
      ? { ...usage, isUnlimited: unlimited }
      : null,
    dataAllowance,
    dataPlan,
  });

  const remPct =
    !unlimited && usage
      ? remainingPercent(usage.remainingDataGB, usage.initialDataGB)
      : null;
  const tone =
    !unlimited && usage
      ? dataUsageTone(remPct, usage.remainingDataGB)
      : "unknown";
  const usedPct =
    unlimited || !usage
      ? null
      : usage.usagePercent != null && Number.isFinite(usage.usagePercent)
        ? Math.min(100, Math.max(0, usage.usagePercent))
        : remPct != null
          ? Math.min(100, Math.max(0, 100 - remPct))
          : null;

  const daysLeft =
    usage?.daysRemaining ??
    daysLeftFromExpiresAt(usage?.expiresAt ?? lifecycle?.expiresAtIso ?? null);
  const daysBadge = daysLeftBadgeLabel(daysLeft);

  const canUpdate = Boolean(usagePath) && usageEligible && !isRefunded;

  const isExpiredStatus =
    /expir/i.test(statusText) ||
    usage?.isExpired === true ||
    lifecycle?.lifecycleStatus === "EXPIRED" ||
    (daysLeft != null && daysLeft < 0);
  const isDepletedStatus = /deplet/i.test(statusText);
  // Never append remaining-days next to Expired / Refunded / Depleted chips.
  const showDaysSuffix =
    Boolean(daysBadge) &&
    !isRefunded &&
    !isExpiredStatus &&
    !isDepletedStatus &&
    !/day/i.test(statusText);

  const activatedLabel = formatOrderDetailWhen(
    usage?.activatedAt ?? lifecycle?.activatedAtIso ?? null
  );
  const expiresMetaLabel = formatOrderDetailWhen(
    usage?.expiresAt ?? lifecycle?.expiresAtIso ?? null
  );
  const showActivationMeta =
    !isRefunded &&
    (activatedLabel !== "—" || expiresMetaLabel !== "—");

  const loadUsage = useCallback(async () => {
    if (!usagePath || !canUpdate) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(usagePath, {
        method: "GET",
        cache: "no-store",
        credentials: "same-origin",
      });
      const json = (await res.json().catch(() => null)) as {
        success?: boolean;
        error?: string;
        usage?: Record<string, unknown>;
      } | null;
      if (!res.ok || !json?.success || !json.usage) {
        setError(
          json?.error ||
            "Live usage is temporarily unavailable. Please try again later."
        );
        return;
      }
      setLiveUsage(
        mapLiveUsage(json.usage, {
          dataAllowance,
          dataPlan,
        })
      );
      router.refresh();
    } catch {
      setError("Live usage is temporarily unavailable. Please try again later.");
    } finally {
      setLoading(false);
    }
  }, [usagePath, canUpdate, router, dataAllowance, dataPlan]);

  useEffect(() => {
    if (!autoRefresh || !canUpdate || liveUsage || loading) return;
    void loadUsage();
    // Intentionally once when deep-linked / partner opens usage.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoRefresh, canUpdate]);

  async function onShare() {
    if (typeof window === "undefined") return;
    const raw = (shareUrl ?? "").trim();
    const url = raw
      ? raw.startsWith("http://") || raw.startsWith("https://")
        ? raw
        : new URL(raw, window.location.origin).href
      : window.location.href;
    const titleText = (shareTitle ?? dataPlan ?? "MAP eSIM").trim();
    try {
      if (typeof navigator.share === "function") {
        await navigator.share({ title: titleText, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setShareCopied(true);
      window.setTimeout(() => setShareCopied(false), 2000);
    } catch {
      try {
        await navigator.clipboard.writeText(url);
        setShareCopied(true);
        window.setTimeout(() => setShareCopied(false), 2000);
      } catch {
        setShareCopied(false);
      }
    }
  }

  // View QR / Share / Download only when callers explicitly opt in.
  const showViewQr = Boolean(onViewQr || viewQrHref) && !isRefunded;
  const showShare = (enableShare || Boolean(shareUrl)) && !isRefunded;
  const showDownload = Boolean(qrDownloadHref) && !isRefunded;
  const showAddData = Boolean(addDataHref) && !isRefunded;
  const showRaiseIssue = Boolean(onRaiseIssue || raiseIssueHref);
  // Keep the action bar when a ticket pill / modal lives in raiseIssueExtra
  // even after Raise issue is hidden for an open ticket.
  const showActionBar =
    !hideActions &&
    (showViewQr ||
      showShare ||
      showDownload ||
      showAddData ||
      showRaiseIssue ||
      Boolean(refundAction) ||
      Boolean(raiseIssueExtra));

  const shellClass =
    variant === "modal"
      ? "relative mx-auto flex max-h-[min(92vh,880px)] w-full max-w-lg flex-col overflow-hidden rounded-[24px] border border-[#1E3A5F] bg-[#061A33] shadow-[0_24px_64px_rgba(6,26,51,0.55)]"
      : "min-w-0 overflow-hidden rounded-[24px] border border-[#1E3A5F] bg-[#061A33] shadow-[0_14px_36px_rgba(6,26,51,0.35)]";

  return (
    <section
      aria-labelledby={headingId}
      className={shellClass}
      data-order-id={orderId}
    >
      <header className="flex min-w-0 items-center justify-between gap-3 border-b border-[#1E3A5F] bg-[#0A2340] px-3 py-3 sm:px-5 sm:py-3.5">
        <h2
          id={headingId}
          className="min-w-0 truncate font-[family-name:var(--font-heading,Poppins,Inter,system-ui,sans-serif)] text-base font-bold tracking-tight text-white sm:text-lg"
        >
          {title}
        </h2>
        {variant === "modal" && onClose ? (
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#1E3A5F] bg-white/5 text-white/90 transition hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00B8E6]"
            aria-label="Close order details"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        ) : null}
      </header>

      <div className="min-h-0 min-w-0 flex-1 space-y-4 overflow-x-hidden overflow-y-auto px-3 py-4 sm:px-5">
        {isRefunded ? (
          <div
            className="rounded-2xl border border-red-500/40 bg-red-500/15 px-4 py-3.5"
            role="alert"
          >
            <p className="text-sm font-bold text-red-100">Order Refunded</p>
            <p className="mt-1.5 text-sm leading-relaxed text-red-100/90">
              This order has been refunded. The eSIM QR code is no longer valid
              and cannot be activated.
            </p>
            {refundedAtLabel ? (
              <p className="mt-2 text-xs font-medium text-red-200/90">
                Refunded on: {refundedAtLabel}
              </p>
            ) : null}
          </div>
        ) : null}

        <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-white/45">
              eSIM Status
            </p>
            <span
              className={`mt-1.5 inline-flex max-w-full flex-wrap items-center gap-2 rounded-full border px-3 py-1 text-xs font-bold tracking-wide ${statusBadgeClass(statusText, isRefunded)}`}
            >
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${statusDotClass(statusText, isRefunded)}`}
                aria-hidden="true"
              />
              <span className="min-w-0 break-words">
                {isExpiredStatus && !isRefunded ? "Expired" : statusText}
              </span>
              {showDaysSuffix ? (
                <span className="font-semibold text-white/70">
                  ({daysBadge})
                </span>
              ) : null}
            </span>
          </div>
          {canUpdate ? (
            <button
              type="button"
              onClick={() => void loadUsage()}
              disabled={loading}
              aria-busy={loading || undefined}
              className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl border border-[#1E3A5F] bg-white/8 px-3.5 text-sm font-semibold text-white transition hover:bg-white/12 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00B8E6] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? (
                <BrandPendingLabel label="Updating…" />
              ) : (
                <>
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  Update
                </>
              )}
            </button>
          ) : null}
        </div>

        {showActivationMeta ? (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div className="rounded-xl border border-[#1E3A5F] bg-[#0A2340] px-3 py-2.5">
              <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-white/45">
                Activated
              </p>
              <p className="mt-1 text-sm font-semibold text-white break-words">
                {activatedLabel}
              </p>
            </div>
            <div className="rounded-xl border border-[#1E3A5F] bg-[#0A2340] px-3 py-2.5">
              <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-white/45">
                Expires
              </p>
              <p className="mt-1 text-sm font-semibold text-white break-words">
                {isExpiredStatus && expiresMetaLabel === "—"
                  ? "Expired"
                  : expiresMetaLabel}
              </p>
            </div>
          </div>
        ) : null}

        {error ? (
          <p
            className="rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-sm text-white/70"
            role="status"
          >
            {error}
          </p>
        ) : null}

        <div className="rounded-2xl border border-[#1E3A5F] bg-[#0A2340] px-3.5 py-3.5">
          {unlimited ? (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold text-white">Data</p>
                <span className="inline-flex items-center rounded-full border border-[#00B8E6]/40 bg-[#00B8E6]/15 px-2.5 py-0.5 text-xs font-bold text-[#00B8E6]">
                  ∞ Unlimited
                </span>
              </div>
              {fairUseDisclosure || fairUseHint ? (
                <p className="text-xs leading-relaxed text-white/65">
                  {fairUseDisclosure || fairUseHint}
                </p>
              ) : null}
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-end justify-between gap-2">
                <p className="text-sm font-semibold text-white">Data Usage</p>
                <p className="text-sm font-bold tabular-nums text-white">
                  {formatOrderDetailGb(usage?.remainingDataGB ?? null, {
                    unit: "auto",
                  })}{" "}
                  <span className="font-medium text-white/55">left</span>
                </p>
              </div>
              {usedPct != null ? (
                <div
                  className="mt-3 h-2.5 overflow-hidden rounded-full bg-[#061A33]"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(usedPct)}
                  aria-label="Data usage"
                >
                  <div
                    className={`h-full rounded-full transition-[width] duration-300 ${progressBarClass(tone)}`}
                    style={{
                      width: `${Math.max(
                        usedPct,
                        tone === "depleted" ? 100 : usedPct
                      )}%`,
                    }}
                  />
                </div>
              ) : (
                <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-[#061A33]" />
              )}
              <p className="mt-2 text-xs text-white/55">
                {formatOrderDetailGb(usage?.usedDataGB ?? null)} used of{" "}
                {formatOrderDetailGb(usage?.initialDataGB ?? null)}
              </p>
              {fairUseHint ? (
                <p className="mt-2 text-xs leading-relaxed text-white/65">
                  High-speed · {fairUseHint}
                </p>
              ) : null}
            </>
          )}
          {lifecycle?.syncedAtLabel && !liveUsage ? (
            <p className="mt-2 text-[11px] text-white/40">
              Cached · last sync {lifecycle.syncedAtLabel}
            </p>
          ) : null}
        </div>

        <dl className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="min-w-0 rounded-xl border border-[#1E3A5F] bg-[#0A2340] px-3 py-2.5">
            <dt className="text-[10px] font-semibold uppercase tracking-[0.08em] text-white/45">
              Data Plan
            </dt>
            <dd className="mt-1 text-sm font-semibold text-white break-words">
              {dataPlan}
            </dd>
          </div>
          <div className="min-w-0 rounded-xl border border-[#1E3A5F] bg-[#0A2340] px-3 py-2.5">
            <dt className="text-[10px] font-semibold uppercase tracking-[0.08em] text-white/45">
              Validity Period
            </dt>
            <dd className="mt-1 text-sm font-semibold text-white break-words">
              {validityPeriod}
            </dd>
          </div>
          <div className="min-w-0 rounded-xl border border-[#1E3A5F] bg-[#0A2340] px-3 py-2.5">
            <dt className="text-[10px] font-semibold uppercase tracking-[0.08em] text-white/45">
              Amount Paid
            </dt>
            <dd className="mt-1 text-sm font-semibold tabular-nums text-white">
              {amountPaid}
            </dd>
          </div>
          <div className="min-w-0 rounded-xl border border-[#1E3A5F] bg-[#0A2340] px-3 py-2.5">
            <dt className="text-[10px] font-semibold uppercase tracking-[0.08em] text-white/45">
              Purchased
            </dt>
            <dd className="mt-1 text-sm font-semibold text-white break-words">
              {purchasedAt || "—"}
            </dd>
          </div>
        </dl>

        {showActionBar ? (
          <div className="space-y-2.5 border-t border-[#1E3A5F] pt-4">
            {showViewQr || showShare || showDownload ? (
              <div className="flex flex-wrap items-center gap-2">
                {showViewQr ? (
                  onViewQr ? (
                    <button
                      type="button"
                      onClick={onViewQr}
                      className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-[#1E3A5F] bg-white/5 px-3 text-xs font-semibold text-white/85 transition hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00B8E6]"
                    >
                      <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                      View QR
                    </button>
                  ) : (
                    <Link
                      href={viewQrHref!}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-[#1E3A5F] bg-white/5 px-3 text-xs font-semibold text-white/85 transition hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00B8E6]"
                    >
                      <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                      View QR
                    </Link>
                  )
                ) : null}
                {showShare ? (
                  <button
                    type="button"
                    onClick={() => void onShare()}
                    className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-[#1E3A5F] bg-white/5 px-3 text-xs font-semibold text-white/85 transition hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00B8E6]"
                    aria-label="Share"
                  >
                    <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                    {shareCopied ? "Copied" : "Share"}
                  </button>
                ) : null}
                {showDownload ? (
                  <a
                    href={qrDownloadHref!}
                    className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-[#1E3A5F] bg-white/5 px-3 text-xs font-semibold text-white/85 transition hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00B8E6]"
                    aria-label="Download QR"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    Download
                  </a>
                ) : null}
              </div>
            ) : null}

            {showAddData ? (
              <div className="w-full space-y-2">
                <Link
                  href={addDataHref!}
                  className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#00F05A] px-4 text-sm font-bold text-[#061A33] shadow-[0_10px_24px_rgba(0,240,90,0.28)] transition hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00B8E6]"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Add data to this eSIM
                </Link>
                <p className="text-center text-xs text-white/55">
                  Top-ups earn Rewards points (100 points = $1).
                </p>
              </div>
            ) : null}

            <div className="flex flex-wrap items-center gap-2">
              {showRaiseIssue ? (
                onRaiseIssue ? (
                  <button
                    type="button"
                    onClick={onRaiseIssue}
                    className="inline-flex h-10 items-center justify-center rounded-xl border border-[#1E3A5F] bg-transparent px-3.5 text-sm font-semibold text-white/80 transition hover:bg-white/6 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00B8E6]"
                  >
                    Raise issue
                  </button>
                ) : (
                  <Link
                    href={raiseIssueHref!}
                    className="inline-flex h-10 items-center justify-center rounded-xl border border-[#1E3A5F] bg-transparent px-3.5 text-sm font-semibold text-white/80 transition hover:bg-white/6 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00B8E6]"
                  >
                    Raise issue
                  </Link>
                )
              ) : null}
              {raiseIssueExtra}
              {refundAction}
            </div>
          </div>
        ) : null}

        {footer}
      </div>
    </section>
  );
}
