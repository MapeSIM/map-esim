/**
 * Server-only Nodemailer transport cache and channel send helper.
 * Never import from client components.
 */

import nodemailer, { type Transporter } from "nodemailer";
import type { Attachment } from "nodemailer/lib/mailer";
import type SMTPTransport from "nodemailer/lib/smtp-transport";
import {
  getEmailConfig,
  sanitizeEmailHeaderValue,
  type EmailChannel,
} from "@/app/lib/email/config";
import { EMAIL_LOGO_CID, getEmailLogoAttachment } from "@/app/lib/email/logo";
import { isValidEmail } from "@/app/lib/email/isValidEmail";

/** Env bag for SMTP helpers — accepts partial maps in QA without requiring NODE_ENV. */
export type SmtpEnvBag = NodeJS.ProcessEnv | Record<string, string | undefined>;

/**
 * Nodemailer SMTP options plus runtime `family` (IPv4/IPv6 preference).
 * `@types/nodemailer` omits `family`, but nodemailer passes it through to the socket.
 */
export type MapSmtpTransportOptions = SMTPTransport.Options & {
  family: 0 | 4 | 6;
};

type CachedTransporter = {
  fingerprint: string;
  transporter: Transporter;
};

const transporterCache = new Map<EmailChannel, CachedTransporter>();

export const SMTP_TLS_MIN_VERSION = "TLSv1.2";

/**
 * Fail-fast SMTP timeouts.
 * Vercel: keep tight (near 15s function budget).
 * VPS / non-Vercel: slightly longer (Hostinger SMTP often needs >4s).
 * Overrides: SMTP_CONNECTION_TIMEOUT_MS / SMTP_GREETING_TIMEOUT_MS /
 * SMTP_SOCKET_TIMEOUT_MS (clamped 1000–30000).
 */
export function resolveSmtpTimeoutMs(
  envKey: string,
  vercelDefault: number,
  vpsDefault: number,
  env: SmtpEnvBag = process.env
): number {
  const raw = Number((env[envKey] ?? "").trim());
  if (Number.isFinite(raw) && raw >= 1_000 && raw <= 30_000) {
    return Math.floor(raw);
  }
  const onVercel = (env.VERCEL ?? "").trim() === "1";
  return onVercel ? vercelDefault : vpsDefault;
}

export const SMTP_TRANSPORT_TIMEOUT_MS = {
  connection: resolveSmtpTimeoutMs("SMTP_CONNECTION_TIMEOUT_MS", 4_000, 10_000),
  greeting: resolveSmtpTimeoutMs("SMTP_GREETING_TIMEOUT_MS", 4_000, 10_000),
  socket: resolveSmtpTimeoutMs("SMTP_SOCKET_TIMEOUT_MS", 5_000, 15_000),
} as const;

/**
 * Nodemailer `family` (0 = dual stack, 4 = IPv4, 6 = IPv6).
 * Default 4 avoids ETIMEDOUT when AAAA is advertised but the VPS path is broken.
 * Override with SMTP_SOCKET_FAMILY=0|4|6.
 */
export function resolveSmtpSocketFamily(
  env: SmtpEnvBag = process.env
): 0 | 4 | 6 {
  const raw = (env.SMTP_SOCKET_FAMILY ?? "").trim();
  if (raw === "0") return 0;
  if (raw === "6") return 6;
  return 4;
}

function fingerprintFor(channel: EmailChannel): string | null {
  const config = getEmailConfig(channel);
  if (!config.configured) return null;
  // Do not include password in logs; fingerprint is process-local only.
  return [
    config.smtp.host,
    config.smtp.port,
    config.smtp.secure ? "1" : "0",
    config.smtp.requireTLS ? "1" : "0",
    config.smtp.user,
    // Length-only marker so password rotation invalidates cache without storing secret.
    `p${config.smtp.password.length}`,
  ].join("|");
}

export function getChannelTransporter(
  channel: EmailChannel
): Transporter | null {
  const config = getEmailConfig(channel);
  if (!config.configured) return null;

  const fingerprint = fingerprintFor(channel);
  if (!fingerprint) return null;

  const cached = transporterCache.get(channel);
  if (cached && cached.fingerprint === fingerprint) {
    return cached.transporter;
  }

  const smtpOptions: MapSmtpTransportOptions = {
    host: config.smtp.host,
    port: config.smtp.port,
    secure: config.smtp.secure,
    requireTLS: config.smtp.requireTLS || undefined,
    // Default IPv4 — avoids ETIMEDOUT when IPv6 is advertised but blocked (VPS).
    family: resolveSmtpSocketFamily(),
    auth: {
      user: config.smtp.user,
      pass: config.smtp.password,
    },
    connectionTimeout: SMTP_TRANSPORT_TIMEOUT_MS.connection,
    greetingTimeout: SMTP_TRANSPORT_TIMEOUT_MS.greeting,
    socketTimeout: SMTP_TRANSPORT_TIMEOUT_MS.socket,
    tls: {
      minVersion: SMTP_TLS_MIN_VERSION,
      servername: config.smtp.host,
    },
  };
  // Variable (not object literal) so createTransport resolves the SMTP overload
  // despite `family` being omitted from @types/nodemailer.
  const transporter = nodemailer.createTransport(smtpOptions);

  transporterCache.set(channel, { fingerprint, transporter });
  return transporter;
}

export type SendChannelMailResult =
  | { ok: true; messageId?: string }
  | {
      ok: false;
      reason: "not_configured" | "send_failed" | "invalid_recipient";
      /** Safe machine reason only — never raw SMTP secrets. */
      detail?: string;
    };

/**
 * Normalize optional CC list. Empty/omitted → [].
 * Any invalid address fails closed (caller must not send).
 */
export function normalizeOptionalCc(
  cc: string[] | undefined
): { ok: true; cc: string[] } | { ok: false } {
  if (cc == null) return { ok: true, cc: [] };
  if (!Array.isArray(cc)) return { ok: false };
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of cc) {
    const addr = String(raw ?? "")
      .trim()
      .toLowerCase();
    if (!addr) continue;
    if (!isValidEmail(addr) || addr.length > 254) return { ok: false };
    if (seen.has(addr)) continue;
    seen.add(addr);
    out.push(addr);
    if (out.length > 20) return { ok: false };
  }
  return { ok: true, cc: out };
}

/**
 * Send mail through a fixed channel identity.
 * From / Reply-To are taken from the channel registry — never from callers.
 * Optional `cc` is validated; omitting it preserves legacy single-recipient behavior.
 */
export async function sendChannelMail(options: {
  channel: EmailChannel;
  to: string;
  subject: string;
  text: string;
  html: string;
  /** Optional CC recipients. Omitted/empty = legacy behavior. Invalid → invalid_recipient. */
  cc?: string[];
  attachments?: Attachment[];
  headers?: Record<string, string>;
  messageId?: string;
}): Promise<SendChannelMailResult> {
  const to = options.to.trim();
  if (!to || !isValidEmail(to)) {
    return { ok: false, reason: "invalid_recipient" };
  }

  const ccParsed = normalizeOptionalCc(options.cc);
  if (!ccParsed.ok) {
    return { ok: false, reason: "invalid_recipient" };
  }
  const cc = ccParsed.cc.filter((addr) => addr !== to.toLowerCase());

  const config = getEmailConfig(options.channel);
  if (!config.configured) {
    console.error(
      `Email skipped: channel "${options.channel}" is not configured`
    );
    return { ok: false, reason: "not_configured" };
  }

  const transporter = getChannelTransporter(options.channel);
  if (!transporter) {
    return { ok: false, reason: "not_configured" };
  }

  const subject = sanitizeEmailHeaderValue(options.subject, 180);
  if (!subject) {
    return { ok: false, reason: "send_failed" };
  }

  const logo = getEmailLogoAttachment();
  const extra = options.attachments || [];
  // Keep logo CID unique; never collide with order QR CID attachments.
  const attachments = [
    ...(logo ? [logo] : []),
    ...extra.filter((item) => item.cid !== EMAIL_LOGO_CID),
  ];

  const envelopeTo = cc.length ? [to, ...cc] : [to];

  /** Outer race so hung sockets cannot stall the serverless invocation. */
  const OUTER_SEND_TIMEOUT_MS =
    SMTP_TRANSPORT_TIMEOUT_MS.connection +
    SMTP_TRANSPORT_TIMEOUT_MS.greeting +
    SMTP_TRANSPORT_TIMEOUT_MS.socket +
    1_500;

  try {
    const info = await Promise.race([
      transporter.sendMail({
        from: config.from,
        replyTo: config.replyTo,
        to,
        ...(cc.length ? { cc } : {}),
        subject,
        text: options.text,
        html: options.html,
        attachments: attachments.length ? attachments : undefined,
        headers: options.headers,
        messageId: options.messageId,
        envelope: {
          from: config.mailbox,
          to: envelopeTo,
        },
      }),
      new Promise<never>((_, reject) => {
        const timer = setTimeout(() => {
          closeChannelTransporter(options.channel);
          reject(
            Object.assign(new Error("smtp_outer_timeout"), {
              code: "ETIMEDOUT",
            })
          );
        }, OUTER_SEND_TIMEOUT_MS);
        if (typeof timer === "object" && timer && "unref" in timer) {
          try {
            (timer as NodeJS.Timeout).unref();
          } catch {
            /* ignore */
          }
        }
      }),
    ]);
    const messageId =
      typeof info?.messageId === "string" && info.messageId.trim()
        ? info.messageId.trim().slice(0, 200)
        : undefined;
    return { ok: true, messageId };
  } catch (error) {
    // Log provider failure code only — never message/stack (may include SMTP secrets).
    const code =
      error &&
      typeof error === "object" &&
      "code" in error &&
      typeof (error as { code?: unknown }).code === "string"
        ? String((error as { code: string }).code).slice(0, 64)
        : "";
    const detail = sanitizeSmtpFailureDetail(code);
    console.error(
      `Email send failed for channel "${options.channel}"${
        code ? ` code=${code}` : ""
      }`
    );
    return {
      ok: false,
      reason: "send_failed",
      detail,
    };
  }
}

/** Map Nodemailer/network codes to opaque machine details — never raw messages. */
export function sanitizeSmtpFailureDetail(code: string | null | undefined): string {
  const c = String(code ?? "")
    .trim()
    .toUpperCase()
    .slice(0, 64);
  if (
    c === "ETIMEDOUT" ||
    c === "ESOCKETTIMEDOUT" ||
    c === "ETIMEDOUT_CONNECTION" ||
    c === "CONNECTIONTIMEOUT" ||
    c === "GREETINGTIMEOUT" ||
    c === "SOCKETTIMEOUT"
  ) {
    return "smtp_connection_timeout";
  }
  if (
    c === "ECONNREFUSED" ||
    c === "ECONNECTION" ||
    c === "ECONNRESET" ||
    c === "ENOTFOUND" ||
    c === "EHOSTUNREACH" ||
    c === "ENETUNREACH"
  ) {
    return "smtp_connection_failed";
  }
  if (c === "EAUTH" || c === "INVALIDLOGIN") {
    return "smtp_auth_failed";
  }
  if (!c) return "send_failed";
  // Keep short opaque codes only (A-Z0-9_); drop free-form provider text.
  if (/^[A-Z0-9_]{2,64}$/.test(c)) return c.toLowerCase();
  return "send_failed";
}

/**
 * Close and drop a cached transporter so timed-out sendMail cannot keep the
 * serverless event loop alive after Promise.race rejects.
 */
export function closeChannelTransporter(channel: EmailChannel): void {
  const cached = transporterCache.get(channel);
  if (!cached) return;
  transporterCache.delete(channel);
  try {
    cached.transporter.close();
  } catch {
    // Ignore close errors — goal is to release sockets.
  }
}

/** Test helper — clears cached transporters (does not log secrets). */
export function clearTransporterCache(): void {
  for (const channel of [...transporterCache.keys()]) {
    closeChannelTransporter(channel);
  }
  transporterCache.clear();
}
