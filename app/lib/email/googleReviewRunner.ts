/**
 * Retail-only Google review email batch (~90 minutes after eSIM delivery).
 * Skips all partner / white-label orders. Idempotent via Order.reviewEmailSentAt.
 */
import "server-only";

import { OrderFundingSource, OrderStatus } from "@prisma/client";
import { prisma } from "@/app/lib/db";
import { sendGoogleReviewEmail } from "@/app/lib/email/googleReview";
import { isValidEmail } from "@/app/lib/vesim/server";

const REVIEW_DELAY_MS = 90 * 60 * 1000;
const REVIEW_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const BATCH_TAKE = 40;

const PARTNER_FUNDING: OrderFundingSource[] = [
  OrderFundingSource.PARTNER_BALANCE,
  OrderFundingSource.PARTNER_SPLIT,
  OrderFundingSource.PARTNER_GATEWAY,
];

export type GoogleReviewRunnerCounts = {
  scanned: number;
  sent: number;
  skipped: number;
  failed: number;
};

export type GoogleReviewRunnerResult = {
  ok: boolean;
  counts: GoogleReviewRunnerCounts;
  errorCode: string | null;
  dryRun: boolean;
};

/**
 * Query eligible retail orders and send at most one Google review ask each.
 */
export async function processPendingGoogleReviewEmails(options?: {
  dryRun?: boolean;
  now?: Date;
}): Promise<GoogleReviewRunnerResult> {
  const dryRun = options?.dryRun === true;
  const now = options?.now ?? new Date();
  const windowEnd = new Date(now.getTime() - REVIEW_DELAY_MS);
  const windowStart = new Date(now.getTime() - REVIEW_MAX_AGE_MS);

  const counts: GoogleReviewRunnerCounts = {
    scanned: 0,
    sent: 0,
    skipped: 0,
    failed: 0,
  };

  try {
    const candidates = await prisma.order.findMany({
      where: {
        status: OrderStatus.COMPLETED,
        reviewEmailSentAt: null,
        partnerEsimPurchase: { is: null },
        AND: [
          {
            OR: [
              { fundingSource: null },
              { fundingSource: { notIn: PARTNER_FUNDING } },
            ],
          },
        ],
        createdAt: {
          gte: windowStart,
          lte: windowEnd,
        },
        customerEmail: { not: "" },
      },
      orderBy: { createdAt: "asc" },
      take: BATCH_TAKE,
      select: {
        id: true,
        customerEmail: true,
        alternateDeliveryEmail: true,
        destination: true,
        planName: true,
        user: { select: { name: true } },
      },
    });

    counts.scanned = candidates.length;

    for (const order of candidates) {
      const recipient = (
        (order.alternateDeliveryEmail ?? "").trim() ||
        (order.customerEmail ?? "").trim()
      ).toLowerCase();

      if (!recipient || !isValidEmail(recipient)) {
        counts.skipped += 1;
        continue;
      }

      if (dryRun) {
        counts.sent += 1;
        continue;
      }

      // Claim first so concurrent workers cannot double-send.
      const claimed = await prisma.order.updateMany({
        where: { id: order.id, reviewEmailSentAt: null },
        data: { reviewEmailSentAt: now },
      });
      if (claimed.count !== 1) {
        counts.skipped += 1;
        continue;
      }

      try {
        const sendResult = await sendGoogleReviewEmail({
          customerEmail: recipient,
          customerName: order.user?.name ?? null,
          destination: order.destination,
          planName: order.planName,
        });
        if (!sendResult.ok) {
          counts.failed += 1;
          console.error("google_review_email_failed", {
            orderId: order.id,
            reason: sendResult.reason,
          });
          continue;
        }
        counts.sent += 1;
      } catch (error) {
        counts.failed += 1;
        console.error("google_review_email_unhandled", {
          orderId: order.id,
          name: error instanceof Error ? error.name : typeof error,
        });
      }
    }

    return { ok: true, counts, errorCode: null, dryRun };
  } catch (error) {
    console.error("google_review_runner_failed", {
      name: error instanceof Error ? error.name : typeof error,
    });
    return {
      ok: false,
      counts,
      errorCode: "runner_failed",
      dryRun,
    };
  }
}

const INTERVAL_MS = 10 * 60 * 1000;
const GLOBAL_KEY = "__mapEsimGoogleReviewEmailInterval";

type GlobalIntervalHost = typeof globalThis & {
  [GLOBAL_KEY]?: ReturnType<typeof setInterval>;
};

/** Safe background poller for PM2 / long-lived Node (HMR-safe). */
export function startGoogleReviewEmailInterval(): void {
  if (process.env.NEXT_RUNTIME && process.env.NEXT_RUNTIME !== "nodejs") {
    return;
  }
  // Opt-out for tests / one-shot scripts.
  if ((process.env.GOOGLE_REVIEW_EMAIL_INTERVAL ?? "1").trim() === "0") {
    return;
  }

  const host = globalThis as GlobalIntervalHost;
  if (host[GLOBAL_KEY]) return;

  host[GLOBAL_KEY] = setInterval(() => {
    void processPendingGoogleReviewEmails().catch((error) => {
      console.error("google_review_interval_tick_failed", {
        name: error instanceof Error ? error.name : typeof error,
      });
    });
  }, INTERVAL_MS);

  // Unref so the timer does not keep the process alive during short scripts.
  const handle = host[GLOBAL_KEY];
  if (handle && typeof handle.unref === "function") {
    handle.unref();
  }
}
