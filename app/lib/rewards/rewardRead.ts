import "server-only";

import {
  CustomerRewardTransactionType,
  Role,
} from "@prisma/client";
import { prisma } from "@/app/lib/db";
import {
  REWARD_MIN_REDEMPTION_POINTS,
  REWARDS_COPY,
  isRefundRedemptionRestoreIdempotencyKey,
} from "@/app/lib/rewards/rewardConstants";
import { rewardValueCentsFromPoints } from "@/app/lib/rewards/rewardPoints";
import { formatUsdCents } from "@/app/lib/wallet/display";

export type CustomerRewardHistoryItem = {
  id: string;
  label: string;
  pointsLabel: string;
  dateLabel: string;
};

export type CustomerRewardSummary = {
  pointsBalance: number;
  pointsBalanceLabel: string;
  lifetimeEarnedPoints: number;
  rateCopy: string;
  statusCopy: string;
  history: CustomerRewardHistoryItem[];
};

/** Admin customer detail — same ledger rules as /account/rewards, plus value + order refs. */
export type AdminCustomerRewardHistoryItem = CustomerRewardHistoryItem & {
  /** Linked local order when present on the ledger row. */
  orderId: string | null;
};

export type AdminCustomerRewardSummary = {
  pointsBalance: number;
  pointsBalanceLabel: string;
  /** USD display for current balance (1 point = 1 USD cent). */
  rewardValueLabel: string;
  lifetimeEarnedPoints: number;
  lifetimeEarnedLabel: string;
  lifetimeRedeemedPoints: number;
  lifetimeRedeemedLabel: string;
  rateCopy: string;
  statusCopy: string;
  history: AdminCustomerRewardHistoryItem[];
};

function formatDate(value: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
  }).format(value);
}

function historyLabel(type: CustomerRewardTransactionType): string {
  if (type === CustomerRewardTransactionType.REDEMPTION) return "Rewards used";
  if (type === CustomerRewardTransactionType.REDEMPTION_RESTORE) {
    return "Refund reward restore";
  }
  if (type === CustomerRewardTransactionType.PURCHASE_EARN_REVERSAL) {
    return "Refund earn reversal";
  }
  return "eSIM purchase";
}

function historyPointsLabel(pointsDelta: number): string {
  return pointsDelta < 0
    ? `−${Math.abs(pointsDelta)} points`
    : `+${pointsDelta} points`;
}

function includeHistoryRow(row: {
  type: CustomerRewardTransactionType;
  pointsDelta: number;
  idempotencyKey: string;
}): boolean {
  if (row.pointsDelta === 0) return false;
  if (row.type !== CustomerRewardTransactionType.REDEMPTION_RESTORE) {
    return true;
  }
  return isRefundRedemptionRestoreIdempotencyKey(row.idempotencyKey);
}

export async function getCustomerRewardSummary(
  customerUserId: string
): Promise<CustomerRewardSummary | null> {
  const ownerId = (customerUserId ?? "").trim();
  if (!ownerId || ownerId.length > 64) return null;

  const owner = await prisma.user.findUnique({
    where: { id: ownerId },
    select: { id: true, role: true, deletedAt: true },
  });
  if (!owner || owner.deletedAt || owner.role !== Role.CUSTOMER) {
    return null;
  }

  const account = await prisma.customerRewardAccount.findUnique({
    where: { customerUserId: owner.id },
    select: {
      pointsBalance: true,
      lifetimeEarnedPoints: true,
    },
  });
  const pointsBalance = account?.pointsBalance ?? 0;
  const lifetimeEarnedPoints = account?.lifetimeEarnedPoints ?? 0;

  const rows = await prisma.customerRewardTransaction.findMany({
    where: {
      customerUserId: owner.id,
      type: {
        in: [
          CustomerRewardTransactionType.PURCHASE_EARN,
          CustomerRewardTransactionType.PURCHASE_EARN_REVERSAL,
          CustomerRewardTransactionType.REDEMPTION,
          CustomerRewardTransactionType.REDEMPTION_RESTORE,
        ],
      },
    },
    orderBy: { createdAt: "desc" },
    take: 20,
    select: {
      id: true,
      type: true,
      pointsDelta: true,
      createdAt: true,
      idempotencyKey: true,
    },
  });

  return {
    pointsBalance,
    pointsBalanceLabel: String(pointsBalance),
    lifetimeEarnedPoints,
    rateCopy: REWARDS_COPY.rate,
    statusCopy:
      pointsBalance < REWARD_MIN_REDEMPTION_POINTS
        ? REWARDS_COPY.earnMore
        : REWARDS_COPY.useAtCheckout,
    history: rows.filter(includeHistoryRow).map((row) => ({
      id: row.id,
      label: historyLabel(row.type),
      pointsLabel: historyPointsLabel(row.pointsDelta),
      dateLabel: formatDate(row.createdAt),
    })),
  };
}

/**
 * Read-only rewards snapshot for Admin customer detail.
 * Does not mutate earn/redeem rules. Allows deleted/blocked CUSTOMER profiles.
 */
export async function getAdminCustomerRewardSummary(
  customerUserId: string
): Promise<AdminCustomerRewardSummary | null> {
  const ownerId = (customerUserId ?? "").trim();
  if (!ownerId || ownerId.length > 64) return null;

  const owner = await prisma.user.findUnique({
    where: { id: ownerId },
    select: { id: true, role: true },
  });
  if (!owner || owner.role !== Role.CUSTOMER) {
    return null;
  }

  const account = await prisma.customerRewardAccount.findUnique({
    where: { customerUserId: owner.id },
    select: {
      pointsBalance: true,
      lifetimeEarnedPoints: true,
      lifetimeRedeemedPoints: true,
    },
  });
  const pointsBalance = account?.pointsBalance ?? 0;
  const lifetimeEarnedPoints = account?.lifetimeEarnedPoints ?? 0;
  const lifetimeRedeemedPoints = account?.lifetimeRedeemedPoints ?? 0;
  const rewardValueCents = rewardValueCentsFromPoints(
    Math.max(0, pointsBalance)
  );

  const rows = await prisma.customerRewardTransaction.findMany({
    where: {
      customerUserId: owner.id,
      type: {
        in: [
          CustomerRewardTransactionType.PURCHASE_EARN,
          CustomerRewardTransactionType.PURCHASE_EARN_REVERSAL,
          CustomerRewardTransactionType.REDEMPTION,
          CustomerRewardTransactionType.REDEMPTION_RESTORE,
        ],
      },
    },
    orderBy: { createdAt: "desc" },
    take: 20,
    select: {
      id: true,
      type: true,
      pointsDelta: true,
      createdAt: true,
      idempotencyKey: true,
      orderId: true,
    },
  });

  return {
    pointsBalance,
    pointsBalanceLabel: String(pointsBalance),
    rewardValueLabel: formatUsdCents(rewardValueCents),
    lifetimeEarnedPoints,
    lifetimeEarnedLabel: String(lifetimeEarnedPoints),
    lifetimeRedeemedPoints,
    lifetimeRedeemedLabel: String(lifetimeRedeemedPoints),
    rateCopy: REWARDS_COPY.rate,
    statusCopy:
      pointsBalance < REWARD_MIN_REDEMPTION_POINTS
        ? REWARDS_COPY.earnMore
        : REWARDS_COPY.useAtCheckout,
    history: rows.filter(includeHistoryRow).map((row) => ({
      id: row.id,
      label: historyLabel(row.type),
      pointsLabel: historyPointsLabel(row.pointsDelta),
      dateLabel: formatDate(row.createdAt),
      orderId: (row.orderId ?? "").trim() || null,
    })),
  };
}

export async function getCompletedPurchaseRewardPoints(
  customerUserId: string,
  purchaseId: string
): Promise<number> {
  const row = await prisma.customerRewardTransaction.findFirst({
    where: {
      customerUserId,
      purchaseId,
      type: CustomerRewardTransactionType.PURCHASE_EARN,
      pointsDelta: { gt: 0 },
    },
    select: { pointsDelta: true },
  });
  return row?.pointsDelta ?? 0;
}
