import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { BRAND_NAME } from "@/app/lib/brand";
import PartnerSharePageLogo from "@/app/components/partner/PartnerSharePageLogo";
import { getSessionUser } from "@/app/lib/auth/session";
import { humanizeAddDataBlockedReason } from "@/app/lib/esim/addDataPurchaseLabelShared";
import { requireActivePartnerActor } from "@/app/lib/partner/partnerAccess";
import { getPartnerEsimSharePageData } from "@/app/lib/partner/partnerEsimShareRead";
import { resolvePartnerEsimShareToken } from "@/app/lib/partner/partnerEsimShareToken";
import {
  displayShareCompanyName,
  normalizeShareWhatsAppNumber,
  sharePoweredByLabel,
} from "@/app/lib/partner/partnerShareBrandingValidate";
import { buildWhatsAppClickToChatUrl } from "@/app/lib/support/whatsappSupportShared";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * White-label Add More Data entry for share-token holders.
 * - Owning Partner (signed in) → `/partner/orders/{id}/add-data` (wallet + rechargeOrderId).
 * - End customer → branded request path (WhatsApp / support) so the Partner
 *   can fulfill via the portal top-up flow without retail MAP branding leak.
 */
export default async function PartnerShareAddDataPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token: tokenRaw } = await params;
  const token = (tokenRaw ?? "").trim();
  if (!token) notFound();

  const resolved = await resolvePartnerEsimShareToken(token);
  if (!resolved.ok) notFound();

  const data = await getPartnerEsimSharePageData(token);
  if (!data) notFound();

  const backHref = `/share/${encodeURIComponent(token)}`;
  const companyLabel =
    displayShareCompanyName(data.branding.companyName) || BRAND_NAME;
  const websiteUrl = (data.branding.websiteUrl ?? "").trim() || null;
  const supportEmail = (data.branding.supportEmail ?? "").trim() || null;

  const sessionUser = await getSessionUser();
  if (sessionUser?.role === "PARTNER") {
    const actor = await requireActivePartnerActor(sessionUser.id);
    if (actor && actor.partnerId === resolved.partnerId && data.addDataEligible) {
      redirect(
        `/partner/orders/${encodeURIComponent(resolved.orderId)}/add-data`
      );
    }
  }

  const requestMessage = [
    `Hi ${companyLabel},`,
    "",
    "Please Add More Data to my eSIM.",
    `Plan: ${data.planName}`,
    `Destination: ${data.destinationName}`,
    data.dataAllowance !== "Not available"
      ? `Allowance: ${data.dataAllowance}`
      : null,
    "",
    "Thank you.",
  ]
    .filter((line) => line !== null)
    .join("\n");

  const whatsappDigits = normalizeShareWhatsAppNumber(
    data.branding.whatsappNumber
  );
  const whatsappHref = whatsappDigits
    ? buildWhatsAppClickToChatUrl(whatsappDigits, requestMessage)
    : null;

  return (
    <div className="mx-auto min-w-0 w-full max-w-[440px] space-y-5 overflow-x-hidden rounded-3xl border border-[var(--border)] bg-[var(--surface)] px-4 py-5 sm:px-5 sm:py-6">
      <header className="flex min-w-0 flex-col items-center text-center">
        <PartnerSharePageLogo
          src={data.branding.logoUrl}
          alt={companyLabel}
        />
        <p className="mt-3 line-clamp-2 max-w-full min-w-0 break-words text-center text-base font-bold leading-snug text-[var(--heading)] [overflow-wrap:anywhere] sm:text-lg">
          {companyLabel}
        </p>
        <h1 className="mt-4 text-xl font-bold tracking-tight text-[var(--heading)]">
          Add More Data
        </h1>
        <p className="mt-2 max-w-full text-sm text-[var(--text-muted)]">
          {data.destinationName} · {data.planName}
        </p>
      </header>

      <section
        className="rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] px-4 py-5"
        role="status"
      >
        {data.addDataEligible ? (
          <>
            <p className="text-sm font-semibold text-[var(--heading)]">
              Request a top-up from {companyLabel}
            </p>
            <p className="mt-2 text-sm text-[var(--text-muted)]">
              Your provider can add more data to this same eSIM. Send a request
              below — they will complete the white-label Partner top-up
              checkout for you.
            </p>
            <div className="mt-4 flex flex-col gap-2">
              {whatsappHref ? (
                <a
                  href={whatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  referrerPolicy="no-referrer"
                  className="inline-flex h-11 w-full items-center justify-center rounded-xl bg-[#25D366] px-4 text-sm font-bold text-white outline-none transition hover:brightness-105 focus-visible:ring-2 focus-visible:ring-[#25D366]/70"
                >
                  Request on WhatsApp
                </a>
              ) : null}
              {supportEmail ? (
                <a
                  href={`mailto:${encodeURIComponent(supportEmail)}?subject=${encodeURIComponent(`Add More Data — ${data.planName}`)}&body=${encodeURIComponent(requestMessage)}`}
                  className="inline-flex h-11 w-full items-center justify-center rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-4 text-sm font-semibold text-[var(--heading)] outline-none transition hover:border-[var(--border-hover)] focus-visible:ring-2 focus-visible:ring-[var(--accent-strong)]"
                >
                  Email {companyLabel}
                </a>
              ) : null}
              {websiteUrl ? (
                <a
                  href={websiteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  referrerPolicy="no-referrer"
                  className="inline-flex h-11 w-full items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 text-sm font-semibold text-[var(--accent-strong)] outline-none transition hover:underline focus-visible:ring-2 focus-visible:ring-[var(--accent-strong)]"
                >
                  Visit provider website
                </a>
              ) : null}
              {!whatsappHref && !supportEmail && !websiteUrl ? (
                <p className="text-sm text-[var(--text-muted)]">
                  Contact {companyLabel} directly to request Add More Data for
                  this eSIM.
                </p>
              ) : null}
            </div>
          </>
        ) : (
          <>
            <p className="text-sm font-semibold text-[var(--heading)]">
              Add More Data is not available for this eSIM
            </p>
            <p className="mt-2 text-sm text-[var(--text-muted)]">
              {humanizeAddDataBlockedReason("not_supported")}
            </p>
          </>
        )}

        <Link
          href={backHref}
          className="mt-4 inline-flex h-11 w-full items-center justify-center rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-4 text-sm font-semibold text-[var(--heading)] outline-none transition hover:border-[var(--border-hover)] focus-visible:ring-2 focus-visible:ring-[var(--accent-strong)]"
        >
          Back to eSIM
        </Link>
      </section>

      <p className="mx-auto max-w-full break-words text-center text-xs leading-snug text-[var(--text-soft)] [overflow-wrap:anywhere]">
        {sharePoweredByLabel(data.branding.companyName)}
      </p>
    </div>
  );
}
