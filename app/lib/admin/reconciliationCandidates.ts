/**
 * Shared reconciliation candidate inclusion rules for /admin/operations and
 * /admin/reconciliation. Read-only Prisma queries — never mutates rows.
 *
 * Intentionally excludes abandoned checkout drafts (assignment READY, topup
 * AWAITING_PAYMENT / PAYMENT_PENDING); those belong to payment/assignment flows.
 */
import "server-only";

import {
  AdminPackageAssignmentStatus,
  OrderStatus,
  PartnerEsimPurchaseStatus,
  RefundRequestStatus,
  WalletEsimPurchaseStatus,
  WalletTopupStatus,
  WalletTransactionStatus,
  type Prisma,
} from "@prisma/client";
import { prisma, runPrismaTasksInBatches } from "@/app/lib/db";
import {
  RECONCILIATION_STUCK_AGE_MS,
  orderEmailInboxStatusOr,
} from "@/app/lib/admin/reconciliationClassify";

export const RECONCILIATION_CANDIDATE_METRICS_TAKE = 120;
export const RECONCILIATION_CANDIDATE_LIST_TAKE = 40;

export function reconciliationStuckBefore(now: Date = new Date()): Date {
  return new Date(now.getTime() - RECONCILIATION_STUCK_AGE_MS);
}

/** Wallet eSIM purchases that belong in the reconciliation queue. */
export function walletPurchaseReconciliationWhere(
  stuckBefore: Date
): Prisma.WalletEsimPurchaseWhereInput {
  return {
    OR: [
      { status: WalletEsimPurchaseStatus.RECONCILIATION_REQUIRED },
      {
        status: {
          in: [
            WalletEsimPurchaseStatus.FUNDS_RESERVED,
            WalletEsimPurchaseStatus.PROVIDER_PENDING,
          ],
        },
        updatedAt: { lte: stuckBefore },
      },
    ],
  };
}

/** Partner eSIM purchases that belong in the reconciliation queue. */
export function partnerPurchaseReconciliationWhere(
  stuckBefore: Date
): Prisma.PartnerEsimPurchaseWhereInput {
  return {
    OR: [
      { status: PartnerEsimPurchaseStatus.RECONCILIATION_REQUIRED },
      {
        status: PartnerEsimPurchaseStatus.PROVIDER_PENDING,
        updatedAt: { lte: stuckBefore },
      },
    ],
  };
}

/**
 * Admin package assignments in reconciliation.
 * Does NOT include stale READY drafts (assignment/payment flows own those).
 */
export function assignmentReconciliationWhere(
  stuckBefore: Date
): Prisma.AdminPackageAssignmentWhereInput {
  return {
    OR: [
      { status: AdminPackageAssignmentStatus.RECONCILIATION_REQUIRED },
      {
        status: AdminPackageAssignmentStatus.PROVIDER_PENDING,
        updatedAt: { lte: stuckBefore },
      },
    ],
  };
}

/**
 * Wallet top-ups in reconciliation.
 * Does NOT include abandoned AWAITING_PAYMENT / PAYMENT_PENDING drafts.
 */
export function topupReconciliationWhere(): Prisma.WalletTopupWhereInput {
  return { status: WalletTopupStatus.RECONCILIATION_REQUIRED };
}

/** Completed purchases with order-email inbox failures. */
export function orderEmailPurchaseWhere(
  now: Date
): Prisma.WalletEsimPurchaseWhereInput {
  return {
    status: WalletEsimPurchaseStatus.COMPLETED,
    OR: orderEmailInboxStatusOr(now),
  };
}

/** Completed assignments with order-email inbox failures. */
export function orderEmailAssignmentWhere(
  now: Date
): Prisma.AdminPackageAssignmentWhereInput {
  return {
    status: AdminPackageAssignmentStatus.COMPLETED,
    OR: orderEmailInboxStatusOr(now),
  };
}

/** Completed wallet ledger rows with failed / not_configured notifications. */
export function walletEmailReconciliationWhere(): Prisma.WalletTransactionWhereInput {
  return {
    status: WalletTransactionStatus.COMPLETED,
    emailNotificationStatus: { in: ["failed", "not_configured"] },
    reconciliationResolvedAt: null,
  };
}

/**
 * Completed orders still missing ICCID capture (refunded / released excluded).
 */
export function iccidPendingReconciliationWhere(): Prisma.OrderWhereInput {
  return {
    status: OrderStatus.COMPLETED,
    iccidHash: null,
    iccidCapturedAt: null,
    providerOrderId: { not: "" },
    reconciliationResolvedAt: null,
    AND: [
      {
        refundRequests: {
          none: { status: RefundRequestStatus.COMPLETED },
        },
      },
      {
        partnerRefundRequests: {
          none: { status: RefundRequestStatus.COMPLETED },
        },
      },
      {
        OR: [
          { walletEsimPurchase: null },
          {
            walletEsimPurchase: {
              status: { not: WalletEsimPurchaseStatus.FAILED_REFUNDED },
            },
          },
        ],
      },
      {
        OR: [
          { partnerEsimPurchase: null },
          {
            partnerEsimPurchase: {
              status: { not: PartnerEsimPurchaseStatus.FAILED_REFUNDED },
            },
          },
        ],
      },
    ],
  };
}

const metricsPurchaseSelect = {
  status: true,
  providerOrderId: true,
  providerResultKind: true,
  failureCategory: true,
  failureCode: true,
  debitTransactionId: true,
  refundTransactionId: true,
  orderId: true,
  emailDeliveryStatus: true,
  reconciliationResolvedAt: true,
  reconciliationLockedAt: true,
  reconciliationEscalatedAt: true,
  reconciliationEscalationPriority: true,
  updatedAt: true,
  providerRefreshClaimedAt: true,
  providerRefreshCompletedAt: true,
  providerRefreshResult: true,
} as const;

const metricsPartnerSelect = {
  status: true,
  providerOrderId: true,
  providerResultKind: true,
  failureCategory: true,
  failureCode: true,
  debitTransactionId: true,
  refundTransactionId: true,
  orderId: true,
  emailDeliveryStatus: true,
  reconciliationResolvedAt: true,
  reconciliationLockedAt: true,
  reconciliationEscalatedAt: true,
  reconciliationEscalationPriority: true,
  updatedAt: true,
  providerRefreshClaimedAt: true,
  providerRefreshCompletedAt: true,
  providerRefreshResult: true,
} as const;

const metricsAssignmentSelect = {
  status: true,
  providerOrderId: true,
  providerResultKind: true,
  failureCategory: true,
  failureCode: true,
  orderId: true,
  emailDeliveryStatus: true,
  reconciliationResolvedAt: true,
  reconciliationLockedAt: true,
  reconciliationEscalatedAt: true,
  reconciliationEscalationPriority: true,
  updatedAt: true,
  providerRefreshClaimedAt: true,
  providerRefreshCompletedAt: true,
  providerRefreshResult: true,
} as const;

const metricsTopupSelect = {
  status: true,
  failureCategory: true,
  failureCode: true,
  reconciliationResolvedAt: true,
  reconciliationLockedAt: true,
  reconciliationEscalatedAt: true,
  reconciliationEscalationPriority: true,
  updatedAt: true,
} as const;

const metricsWalletEmailSelect = {
  emailNotificationStatus: true,
  reconciliationResolvedAt: true,
  reconciliationLockedAt: true,
  reconciliationEscalatedAt: true,
  reconciliationEscalationPriority: true,
  updatedAt: true,
} as const;

const metricsIccidSelect = {
  status: true,
  providerOrderId: true,
  iccidHash: true,
  iccidCapturedAt: true,
  reconciliationResolvedAt: true,
  reconciliationLockedAt: true,
  reconciliationEscalatedAt: true,
  reconciliationEscalationPriority: true,
  updatedAt: true,
} as const;

/**
 * Ops metrics candidate load — same inclusion rules as the Stuck Cases list.
 * Batched to respect Prisma connection_limit.
 */
export async function loadReconciliationMetricsCandidates(options?: {
  now?: Date;
  take?: number;
  batchConcurrency?: number;
}) {
  const now = options?.now ?? new Date();
  const stuckBefore = reconciliationStuckBefore(now);
  const take = Math.max(
    1,
    Math.floor(options?.take ?? RECONCILIATION_CANDIDATE_METRICS_TAKE) || 1
  );
  const concurrency = options?.batchConcurrency ?? 3;

  const [
    purchases,
    partnerPurchases,
    assignments,
    topups,
    emailPurchases,
    emailAssignments,
    walletEmailTxs,
    iccidOrders,
    resolvedSample,
  ] = await runPrismaTasksInBatches(
    [
      () =>
        prisma.walletEsimPurchase.findMany({
          where: walletPurchaseReconciliationWhere(stuckBefore),
          orderBy: { updatedAt: "desc" },
          take,
          select: metricsPurchaseSelect,
        }),
      () =>
        prisma.partnerEsimPurchase.findMany({
          where: partnerPurchaseReconciliationWhere(stuckBefore),
          orderBy: { updatedAt: "desc" },
          take,
          select: metricsPartnerSelect,
        }),
      () =>
        prisma.adminPackageAssignment.findMany({
          where: assignmentReconciliationWhere(stuckBefore),
          orderBy: { updatedAt: "desc" },
          take,
          select: metricsAssignmentSelect,
        }),
      () =>
        prisma.walletTopup.findMany({
          where: topupReconciliationWhere(),
          orderBy: { updatedAt: "desc" },
          take,
          select: metricsTopupSelect,
        }),
      () =>
        prisma.walletEsimPurchase.findMany({
          where: orderEmailPurchaseWhere(now),
          orderBy: { updatedAt: "desc" },
          take,
          select: metricsPurchaseSelect,
        }),
      () =>
        prisma.adminPackageAssignment.findMany({
          where: orderEmailAssignmentWhere(now),
          orderBy: { updatedAt: "desc" },
          take,
          select: metricsAssignmentSelect,
        }),
      () =>
        prisma.walletTransaction.findMany({
          where: walletEmailReconciliationWhere(),
          orderBy: { updatedAt: "desc" },
          take,
          select: metricsWalletEmailSelect,
        }),
      () =>
        prisma.order.findMany({
          where: iccidPendingReconciliationWhere(),
          orderBy: { updatedAt: "desc" },
          take,
          select: metricsIccidSelect,
        }),
      () =>
        prisma.walletEsimPurchase.findMany({
          where: { NOT: { reconciliationResolvedAt: null } },
          orderBy: { reconciliationResolvedAt: "desc" },
          take,
          select: metricsPurchaseSelect,
        }),
    ] as const,
    concurrency
  );

  const truncated =
    purchases.length >= take ||
    partnerPurchases.length >= take ||
    assignments.length >= take ||
    topups.length >= take ||
    emailPurchases.length >= take ||
    emailAssignments.length >= take ||
    walletEmailTxs.length >= take ||
    iccidOrders.length >= take ||
    resolvedSample.length >= take;

  return {
    purchases,
    partnerPurchases,
    assignments,
    topups,
    emailPurchases,
    emailAssignments,
    walletEmailTxs,
    iccidOrders,
    resolvedSample,
    truncated,
  };
}
