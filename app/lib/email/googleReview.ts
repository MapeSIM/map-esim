/**
 * Retail MAP eSIM Google review ask — email + URL helpers.
 * Never used for partner / white-label orders.
 */
import "server-only";

import { BRAND_NAME, BRAND_SITE_URL, BRAND_SUPPORT_EMAIL } from "@/app/lib/brand";
import { escapeHtml, renderEmailFooterText } from "@/app/lib/email/brand";
import { renderTransactionalEmailLayoutHtml } from "@/app/lib/email/emailLayout";
import {
  renderEmailCtaButton,
  renderEmailHeading,
  renderEmailLead,
  renderEmailParagraph,
  renderEmailSupportBlock,
} from "@/app/lib/email/emailUi";
import { sendChannelMail } from "@/app/lib/email/transport";
import { isValidEmail } from "@/app/lib/vesim/server";

export const GOOGLE_REVIEW_URL_DEFAULT =
  "https://g.page/r/CTOQlYhu_e49EBM/review";

export const GOOGLE_REVIEW_EMAIL_SUBJECT =
  "How is your MAP eSIM working? ⭐ (Takes 10 seconds)";

/** Public review URL — env override, else official MAP g.page link. */
export function resolveGoogleReviewUrl(
  env: NodeJS.ProcessEnv = process.env
): string {
  const fromEnv =
    (env.GOOGLE_REVIEW_URL ?? "").trim() ||
    (env.NEXT_PUBLIC_GOOGLE_REVIEW_URL ?? "").trim();
  if (fromEnv) {
    try {
      const u = new URL(fromEnv);
      if (u.protocol === "https:" || u.protocol === "http:") {
        return u.toString();
      }
    } catch {
      /* fall through */
    }
  }
  return GOOGLE_REVIEW_URL_DEFAULT;
}

export type GoogleReviewEmailInput = {
  customerEmail: string;
  customerName?: string | null;
  destination?: string | null;
  planName?: string | null;
};

export function renderGoogleReviewEmailHtml(input: GoogleReviewEmailInput): string {
  const name = (input.customerName ?? "").trim() || "there";
  const reviewUrl = resolveGoogleReviewUrl();
  const dest = (input.destination ?? "").trim();
  const plan = (input.planName ?? "").trim();
  const planLine =
    dest || plan
      ? renderEmailParagraph(
          `Your plan${dest ? ` for <strong>${escapeHtml(dest)}</strong>` : ""}${
            plan ? ` (${escapeHtml(plan)})` : ""
          } should be ready to use.`
        )
      : "";

  const contentHtml = [
    renderEmailHeading("Enjoying your MAP eSIM?"),
    renderEmailLead(
      `Hi ${escapeHtml(name)}, quick check — did your ${escapeHtml(BRAND_NAME)} install smoothly?`
    ),
    planLine,
    renderEmailParagraph(
      "If everything is working well, a short Google review helps other travelers find us. It only takes about 10 seconds."
    ),
    renderEmailCtaButton(reviewUrl, "Leave a Google Review", {
      primary: true,
      fullWidth: true,
    }),
    renderEmailParagraph(
      `Need help installing or activating? Message us on WhatsApp from ${escapeHtml(
        BRAND_SITE_URL.replace(/^https?:\/\//, "")
      )} or email ${escapeHtml(BRAND_SUPPORT_EMAIL)} — we’re happy to help.`
    ),
    renderEmailSupportBlock(),
  ].join("\n");

  return renderTransactionalEmailLayoutHtml({
    title: GOOGLE_REVIEW_EMAIL_SUBJECT,
    preheader: "Takes 10 seconds — leave a quick Google review for MAP eSIM.",
    contentHtml,
  });
}

export function renderGoogleReviewEmailText(input: GoogleReviewEmailInput): string {
  const name = (input.customerName ?? "").trim() || "there";
  const reviewUrl = resolveGoogleReviewUrl();
  const dest = (input.destination ?? "").trim();
  const plan = (input.planName ?? "").trim();
  const lines = [
    `Hi ${name},`,
    "",
    `Quick check — did your ${BRAND_NAME} install smoothly?`,
    dest || plan
      ? `Your plan${dest ? ` for ${dest}` : ""}${plan ? ` (${plan})` : ""} should be ready to use.`
      : null,
    "",
    "If everything is working well, a short Google review helps other travelers find us (about 10 seconds):",
    reviewUrl,
    "",
    `Need help installing or activating? Contact WhatsApp support via ${BRAND_SITE_URL} or email ${BRAND_SUPPORT_EMAIL}.`,
    "",
    renderEmailFooterText(),
  ].filter((line): line is string => line != null);
  return lines.join("\n");
}

export type SendGoogleReviewEmailResult =
  | { ok: true }
  | { ok: false; reason: string };

export async function sendGoogleReviewEmail(
  input: GoogleReviewEmailInput
): Promise<SendGoogleReviewEmailResult> {
  const to = (input.customerEmail ?? "").trim();
  if (!to || !isValidEmail(to)) {
    return { ok: false, reason: "invalid_recipient" };
  }

  const result = await sendChannelMail({
    channel: "orders",
    to,
    subject: GOOGLE_REVIEW_EMAIL_SUBJECT,
    html: renderGoogleReviewEmailHtml(input),
    text: renderGoogleReviewEmailText(input),
  });

  if (!result.ok) {
    return { ok: false, reason: result.reason || "send_failed" };
  }
  return { ok: true };
}
