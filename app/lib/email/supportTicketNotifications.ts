/**
 * Two-way support ticket notification emails.
 * Retail → MAP eSIM branding; Partner → partneresim branding (never retail leak).
 */
import "server-only";

import type { OrderSupportTicketActor } from "@prisma/client";
import {
  BRAND_NAME,
  BRAND_SITE_URL,
  BRAND_SUPPORT_EMAIL,
} from "@/app/lib/brand";
import {
  PARTNER_DEFAULT_SITE_ORIGIN,
  PARTNER_SUPPORT_MAILBOX,
  resolvePartnerSiteOrigin,
} from "@/app/lib/email/partnerChannels";
import {
  BORDER,
  BRAND_INK,
  BRAND_LIME,
  CARD_BG,
  escapeHtml,
  PAGE_BG,
  renderEmailFooterText,
} from "@/app/lib/email/brand";
import { renderTransactionalEmailLayoutHtml } from "@/app/lib/email/emailLayout";
import {
  EMAIL_FONT_STACK,
  renderEmailCtaButton,
  renderEmailHeading,
  renderEmailLead,
  renderEmailParagraph,
} from "@/app/lib/email/emailUi";
import { sendChannelMail } from "@/app/lib/email/transport";
import { sendPartnerChannelMail } from "@/app/lib/email/partnerTransport";
import { orderSupportStatusLabel } from "@/app/lib/support/orderSupportTicketConstants";
import { isValidEmail } from "@/app/lib/vesim/server";

function resolveAdminNotificationEmail(
  env: NodeJS.ProcessEnv = process.env
): string {
  const configured = (env.ADMIN_NOTIFICATION_EMAIL ?? "").trim().toLowerCase();
  if (configured && isValidEmail(configured)) return configured;
  return BRAND_SUPPORT_EMAIL;
}

function brandContext(actorType: OrderSupportTicketActor) {
  if (actorType === "PARTNER") {
    const origin = resolvePartnerSiteOrigin().replace(/\/$/, "");
    return {
      brandName: "Partner Portal Support",
      siteOrigin: origin || PARTNER_DEFAULT_SITE_ORIGIN,
      supportEmail: PARTNER_SUPPORT_MAILBOX,
      portalTicketPath: (orderId: string) =>
        `${origin || PARTNER_DEFAULT_SITE_ORIGIN}/partner/orders/${encodeURIComponent(orderId)}`,
      adminTicketPath: (ticketId: string) =>
        `${BRAND_SITE_URL}/admin/support-tickets/${encodeURIComponent(ticketId)}`,
      isPartner: true as const,
    };
  }
  return {
    brandName: BRAND_NAME,
    siteOrigin: BRAND_SITE_URL,
    supportEmail: BRAND_SUPPORT_EMAIL,
    portalTicketPath: (orderId: string) =>
      `${BRAND_SITE_URL}/account/orders/${encodeURIComponent(orderId)}`,
    adminTicketPath: (ticketId: string) =>
      `${BRAND_SITE_URL}/admin/support-tickets/${encodeURIComponent(ticketId)}`,
    isPartner: false as const,
  };
}

function statusBadgeLabel(status: string): string {
  if (status === "INFO_REQUIRED") return "Needs Info";
  return orderSupportStatusLabel(status);
}

function renderTicketMetaHtml(input: {
  ticketId: string;
  orderId: string;
  subjectLabel: string;
  status: string;
}): string {
  const rows = [
    ["Ticket ID", input.ticketId],
    ["Order ID", input.orderId],
    ["Subject", input.subjectLabel],
    ["Status", statusBadgeLabel(input.status)],
  ]
    .map(
      ([label, value]) =>
        `<tr>
  <td style="padding:8px 0;font-size:12px;color:#64748b;width:34%;vertical-align:top;">${escapeHtml(label)}</td>
  <td style="padding:8px 0;font-size:13px;color:#0f172a;font-weight:600;word-break:break-word;">${escapeHtml(value)}</td>
</tr>`
    )
    .join("");
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 18px;background:#f8fafc;border:1px solid ${BORDER};border-radius:12px;">
  <tr><td style="padding:14px 16px;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">${rows}</table>
  </td></tr>
</table>`;
}

function renderAdminReplyBoxHtml(message: string, resolved: boolean): string {
  const title = resolved ? "Resolution" : "Admin Reply / Update";
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 18px;">
  <tr>
    <td style="padding:16px;border-radius:12px;border:1px solid #0d9488;background:#042f2e;">
      <p style="margin:0 0 8px;font-size:11px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:#5eead4;">${escapeHtml(title)}</p>
      <p style="margin:0;font-size:14px;line-height:1.65;color:#ecfdf5;white-space:pre-wrap;">${escapeHtml(message)}</p>
    </td>
  </tr>
</table>`;
}

/** Partner-safe shell — no mapesim.com retail footer/links. */
function renderPartnerSafeEmailLayoutHtml(input: {
  title: string;
  bannerLabel: string;
  preheader?: string;
  contentHtml: string;
  supportEmail: string;
  siteOrigin: string;
}): string {
  const preheader = input.preheader
    ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">${escapeHtml(input.preheader)}</div>`
    : "";
  const footer = `<p style="margin:24px 0 0;font-family:${EMAIL_FONT_STACK};font-size:12px;line-height:1.55;color:#64748b;">
  Support: <a href="mailto:${escapeHtml(input.supportEmail)}" style="color:#0f766e;font-weight:700;">${escapeHtml(input.supportEmail)}</a><br/>
  Portal: <a href="${escapeHtml(input.siteOrigin)}" style="color:#0f766e;font-weight:700;">${escapeHtml(input.siteOrigin.replace(/^https?:\/\//, ""))}</a>
</p>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta http-equiv="Content-Type" content="text/html; charset=UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(input.title)}</title>
</head>
<body style="margin:0;padding:0;background:${PAGE_BG};">
  ${preheader}
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:${PAGE_BG};width:100%;">
    <tr>
      <td align="center" style="padding:28px 14px;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:580px;width:100%;background:${CARD_BG};border:1px solid ${BORDER};border-radius:16px;overflow:hidden;">
          <tr>
            <td align="center" bgcolor="${BRAND_LIME}" style="background:${BRAND_LIME};padding:18px 22px;">
              <p style="margin:0;font-family:${EMAIL_FONT_STACK};font-size:13px;font-weight:800;letter-spacing:0.14em;text-transform:uppercase;color:${BRAND_INK};">
                ${escapeHtml(input.bannerLabel)}
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 24px 24px;font-family:${EMAIL_FONT_STACK};">
              ${input.contentHtml}
              ${footer}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export type TicketNotificationTicket = {
  id: string;
  orderId: string;
  actorType: OrderSupportTicketActor;
  subjectLabel: string;
  status: string;
  submitterEmail: string | null;
  submitterName?: string | null;
};

export async function sendSupportTicketAdminUpdateEmail(input: {
  ticket: TicketNotificationTicket;
  adminMessage: string | null;
  previousStatus: string;
  nextStatus: string;
}): Promise<{ ok: boolean; reason?: string }> {
  const to = (input.ticket.submitterEmail ?? "").trim();
  if (!to || !isValidEmail(to)) {
    return { ok: false, reason: "invalid_recipient" };
  }

  const message = (input.adminMessage ?? "").trim();
  const statusChanged = input.previousStatus !== input.nextStatus;
  const resolved =
    input.nextStatus === "RESOLVED" || input.nextStatus === "REFUNDED";
  // Skip when neither a new message nor a resolve transition happened.
  if (!message && !(statusChanged && resolved)) {
    return { ok: true, reason: "skipped_noop" };
  }

  const brand = brandContext(input.ticket.actorType);
  const shortId = input.ticket.id.slice(-8).toUpperCase();
  const subject = resolved
    ? `Ticket Resolved: ${input.ticket.subjectLabel} (#${shortId})`
    : `Action Needed / Update on Ticket: ${input.ticket.subjectLabel} (#${shortId})`;

  const name = (input.ticket.submitterName ?? "").trim() || "there";
  const ctaUrl = brand.portalTicketPath(input.ticket.orderId);
  const ctaLabel = resolved ? "View ticket in portal" : "View & reply in portal";

  const contentHtml = [
    renderEmailHeading(resolved ? "Ticket resolved" : "Ticket update"),
    renderEmailLead(
      `Hi ${escapeHtml(name)}, here’s an update on your ${escapeHtml(brand.brandName)} support ticket.`
    ),
    renderTicketMetaHtml({
      ticketId: input.ticket.id,
      orderId: input.ticket.orderId,
      subjectLabel: input.ticket.subjectLabel,
      status: input.nextStatus,
    }),
    message ? renderAdminReplyBoxHtml(message, resolved) : "",
    renderEmailCtaButton(ctaUrl, ctaLabel, { primary: true, fullWidth: true }),
    renderEmailParagraph(
      `Need more help? Contact <a href="mailto:${escapeHtml(brand.supportEmail)}" style="color:#0f766e;font-weight:700;">${escapeHtml(brand.supportEmail)}</a>.`
    ),
  ].join("\n");

  const html = brand.isPartner
    ? renderPartnerSafeEmailLayoutHtml({
        title: subject,
        bannerLabel: brand.brandName,
        preheader: resolved
          ? "Your support ticket has been resolved."
          : "There’s an update on your support ticket.",
        contentHtml,
        supportEmail: brand.supportEmail,
        siteOrigin: brand.siteOrigin,
      })
    : renderTransactionalEmailLayoutHtml({
        title: subject,
        bannerLabel: brand.brandName,
        preheader: resolved
          ? "Your support ticket has been resolved."
          : "There’s an update on your support ticket.",
        contentHtml,
      });

  const text = [
    `Hi ${name},`,
    "",
    resolved
      ? "Your support ticket has been resolved."
      : "There’s an update on your support ticket.",
    "",
    `Ticket ID: ${input.ticket.id}`,
    `Order ID: ${input.ticket.orderId}`,
    `Subject: ${input.ticket.subjectLabel}`,
    `Status: ${statusBadgeLabel(input.nextStatus)}`,
    message ? `\nAdmin message:\n${message}\n` : "",
    `${ctaLabel}: ${ctaUrl}`,
    "",
    `Support: ${brand.supportEmail}`,
    "",
    brand.isPartner
      ? `Portal: ${brand.siteOrigin}`
      : renderEmailFooterText(),
  ].join("\n");

  try {
    if (brand.isPartner) {
      const result = await sendPartnerChannelMail({
        channel: "support",
        to,
        subject,
        html,
        text,
      });
      return result.ok ? { ok: true } : { ok: false, reason: result.reason };
    }
    const result = await sendChannelMail({
      channel: "support",
      to,
      subject,
      html,
      text,
    });
    return result.ok ? { ok: true } : { ok: false, reason: result.reason };
  } catch (error) {
    console.error("support_ticket_admin_update_email_failed", {
      ticketId: input.ticket.id,
      name: error instanceof Error ? error.name : typeof error,
    });
    return { ok: false, reason: "send_failed" };
  }
}

export async function sendSupportTicketSubmitterReplyAdminAlert(input: {
  ticket: TicketNotificationTicket;
  replyBody: string;
  senderLabel: string;
}): Promise<{ ok: boolean; reason?: string }> {
  const to = resolveAdminNotificationEmail();
  if (!to || !isValidEmail(to)) {
    return { ok: false, reason: "invalid_recipient" };
  }

  const brand = brandContext(input.ticket.actorType);
  const shortId = input.ticket.id.slice(-8).toUpperCase();
  const subject = `Customer reply on ticket: ${input.ticket.subjectLabel} (#${shortId})`;
  const adminUrl = brand.adminTicketPath(input.ticket.id);

  const contentHtml = [
    renderEmailHeading("New ticket reply"),
    renderEmailLead(
      `${escapeHtml(input.senderLabel)} replied on a support ticket (${escapeHtml(
        input.ticket.actorType === "PARTNER" ? "Partner" : "Customer"
      )}).`
    ),
    renderTicketMetaHtml({
      ticketId: input.ticket.id,
      orderId: input.ticket.orderId,
      subjectLabel: input.ticket.subjectLabel,
      status: input.ticket.status,
    }),
    renderAdminReplyBoxHtml(input.replyBody, false),
    renderEmailCtaButton(adminUrl, "Open ticket in admin", {
      primary: true,
      fullWidth: true,
    }),
  ].join("\n");

  const html = renderTransactionalEmailLayoutHtml({
    title: subject,
    bannerLabel: "MAP eSIM Support",
    contentHtml,
  });

  const text = [
    `${input.senderLabel} replied on a support ticket.`,
    "",
    `Ticket ID: ${input.ticket.id}`,
    `Order ID: ${input.ticket.orderId}`,
    `Subject: ${input.ticket.subjectLabel}`,
    `Status: ${statusBadgeLabel(input.ticket.status)}`,
    "",
    "Reply:",
    input.replyBody,
    "",
    `Admin: ${adminUrl}`,
    "",
    renderEmailFooterText(),
  ].join("\n");

  try {
    const result = await sendChannelMail({
      channel: "support",
      to,
      subject,
      html,
      text,
    });
    return result.ok ? { ok: true } : { ok: false, reason: result.reason };
  } catch (error) {
    console.error("support_ticket_submitter_reply_alert_failed", {
      ticketId: input.ticket.id,
      name: error instanceof Error ? error.name : typeof error,
    });
    return { ok: false, reason: "send_failed" };
  }
}
