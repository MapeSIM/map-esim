/**
 * Admin profit overview — read-only aggregations (integer USD cents).
 * Does not change catalog Customer/Partner revenue cards in revenueOverview.ts.
 *
 * Customer collected = walletAppliedCents + gatewayAmountCents (after promo/rewards).
 * Customer / Partner gross profit = collected|charge − known providerCostCents.
 * Company-funded AdminPackageAssignment cost is a separate cost-only line.
 * Guest Order profit is deferred.
 */
import "server-only";

import { cache } from "react";
import {
  AdminPackageAssignmentStatus,
  OrderFundingSource,
  PartnerEsimPurchaseStatus,
  WalletEsimPurchaseStatus,
} from "@prisma/client";
import {
  REVENUE_PERIOD_LABELS,
  REVENUE_PERIOD_ORDER,
  buildRevenuePeriodBounds,
  type DateBound,
  type RevenuePeriodKey,
} from "@/app/lib/admin/revenueOverviewShared";
import { prisma } from "@/app/lib/db";
import { formatUsdCents } from "@/app/lib/wallet/display";

export type ProfitPeriodMetrics = {
  key: RevenuePeriodKey;
  label: string;
  customerCollectedCents: number;
  customerCollectedLabel: string;
  customerProviderCostCents: number;
  customerProviderCostLabel: string;
  customerMissingProviderCostCount: number;
  customerGrossProfitCents: number;
  customerGrossProfitLabel: string;
  partnerChargeCents: number;
  partnerChargeLabel: string;
  partnerProviderCostCents: number;
  partnerProviderCostLabel: string;
  partnerGrossProfitCents: number;
  partnerGrossProfitLabel: string;
  combinedGrossProfitCents: number;
  combinedGrossProfitLabel: string;
  companyFundedProviderCostCents: number;
  companyFundedProviderCostLabel: string;
  expensesCents: number;
  expensesLabel: string;
  netProfitCents: number;
  netProfitLabel: string;
};

export type AdminProfitOverviewData = {
  generatedAtLabel: string;
  periods: ProfitPeriodMetrics[];
};

function centsFromAggregate(value: number | bigint | null | undefined): number {
  if (value == null) return 0;
  const n = typeof value === "bigint" ? Number(value) : value;
  return Number.isFinite(n) && Number.isSafeInteger(n) ? Math.trunc(n) : 0;
}

function purchaseCompletedAtFilter(bound: DateBound) {
  if (!bound.gte && !bound.lt) return {};
  const range: { gte?: Date; lt?: Date } = {};
  if (bound.gte) range.gte = bound.gte;
  if (bound.lt) range.lt = bound.lt;
  return {
    OR: [
      { completedAt: range },
      { AND: [{ completedAt: null }, { createdAt: range }] },
    ],
  };
}

function incurredOnFilter(bound: DateBound) {
  if (!bound.gte && !bound.lt) return {};
  const range: { gte?: Date; lt?: Date } = {};
  if (bound.gte) range.gte = bound.gte;
  if (bound.lt) range.lt = bound.lt;
  return { incurredOn: range };
}

function formatGeneratedAt(date: Date): string {
  return (
    new Intl.DateTimeFormat("en-GB", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "UTC",
    }).format(date) + " UTC"
  );
}

/**
 * Aggregated profit KPIs. Call only after requireRole("ADMIN") + REVENUE_VIEW.
 * Uses Prisma batch `$transaction([...])` (not interactive, not Promise.all).
 */
export async function getAdminProfitOverview(
  now: Date = new Date()
): Promise<AdminProfitOverviewData> {
  return getAdminProfitOverviewCached(now.getTime());
}

const getAdminProfitOverviewCached = cache(
  async (nowMs: number): Promise<AdminProfitOverviewData> => {
    const now = new Date(nowMs);
    const bounds = buildRevenuePeriodBounds(now);

    const ops = REVENUE_PERIOD_ORDER.flatMap((key) => {
      const bound = bounds[key];
      const purchaseWhen = purchaseCompletedAtFilter(bound);
      const expenseWhen = incurredOnFilter(bound);
      const customerCompleted = {
        status: WalletEsimPurchaseStatus.COMPLETED,
        NOT: { fundingSource: OrderFundingSource.COMPANY_FUNDED },
        ...purchaseWhen,
      };

      return [
        // 0 — customer cash collected (wallet + gateway)
        prisma.walletEsimPurchase.aggregate({
          _sum: { walletAppliedCents: true, gatewayAmountCents: true },
          where: customerCompleted,
        }),
        // 1 — customer known provider cost
        prisma.walletEsimPurchase.aggregate({
          _sum: { providerCostCents: true },
          where: {
            ...customerCompleted,
            providerCostCents: { not: null },
          },
        }),
        // 2 — customer purchases missing provider cost
        prisma.walletEsimPurchase.count({
          where: {
            ...customerCompleted,
            providerCostCents: null,
          },
        }),
        // 3 — partner charge + provider cost
        prisma.partnerEsimPurchase.aggregate({
          _sum: { partnerChargeCents: true, providerCostCents: true },
          where: {
            status: PartnerEsimPurchaseStatus.COMPLETED,
            ...purchaseWhen,
          },
        }),
        // 4 — company-funded provider cost (excluded from gross profit)
        prisma.adminPackageAssignment.aggregate({
          _sum: { providerCostCents: true },
          where: {
            status: AdminPackageAssignmentStatus.COMPLETED,
            fundingSource: OrderFundingSource.COMPANY_FUNDED,
            ...purchaseWhen,
          },
        }),
        // 5 — recorded business expenses
        prisma.businessExpense.aggregate({
          _sum: { amountCents: true },
          where: {
            currency: "USD",
            ...expenseWhen,
          },
        }),
      ];
    });

    const results = await prisma.$transaction(ops);

    const periods: ProfitPeriodMetrics[] = REVENUE_PERIOD_ORDER.map(
      (key, index) => {
        const base = index * 6;
        const customerCollectedAgg = results[base] as {
          _sum: {
            walletAppliedCents: number | null;
            gatewayAmountCents: number | null;
          };
        };
        const customerCostAgg = results[base + 1] as {
          _sum: { providerCostCents: number | null };
        };
        const customerMissingCount = results[base + 2] as number;
        const partnerAgg = results[base + 3] as {
          _sum: {
            partnerChargeCents: number | null;
            providerCostCents: number | null;
          };
        };
        const companyCostAgg = results[base + 4] as {
          _sum: { providerCostCents: number | null };
        };
        const expenseAgg = results[base + 5] as {
          _sum: { amountCents: number | null };
        };

        const customerCollectedCents =
          centsFromAggregate(customerCollectedAgg._sum.walletAppliedCents) +
          centsFromAggregate(customerCollectedAgg._sum.gatewayAmountCents);
        const customerProviderCostCents = centsFromAggregate(
          customerCostAgg._sum.providerCostCents
        );
        const customerGrossProfitCents =
          customerCollectedCents - customerProviderCostCents;

        const partnerChargeCents = centsFromAggregate(
          partnerAgg._sum.partnerChargeCents
        );
        const partnerProviderCostCents = centsFromAggregate(
          partnerAgg._sum.providerCostCents
        );
        const partnerGrossProfitCents =
          partnerChargeCents - partnerProviderCostCents;

        const combinedGrossProfitCents =
          customerGrossProfitCents + partnerGrossProfitCents;
        const companyFundedProviderCostCents = centsFromAggregate(
          companyCostAgg._sum.providerCostCents
        );
        const expensesCents = centsFromAggregate(expenseAgg._sum.amountCents);
        const netProfitCents = combinedGrossProfitCents - expensesCents;

        return {
          key,
          label: REVENUE_PERIOD_LABELS[key],
          customerCollectedCents,
          customerCollectedLabel: formatUsdCents(customerCollectedCents),
          customerProviderCostCents,
          customerProviderCostLabel: formatUsdCents(customerProviderCostCents),
          customerMissingProviderCostCount: Math.max(
            0,
            Math.trunc(customerMissingCount)
          ),
          customerGrossProfitCents,
          customerGrossProfitLabel: formatUsdCents(customerGrossProfitCents),
          partnerChargeCents,
          partnerChargeLabel: formatUsdCents(partnerChargeCents),
          partnerProviderCostCents,
          partnerProviderCostLabel: formatUsdCents(partnerProviderCostCents),
          partnerGrossProfitCents,
          partnerGrossProfitLabel: formatUsdCents(partnerGrossProfitCents),
          combinedGrossProfitCents,
          combinedGrossProfitLabel: formatUsdCents(combinedGrossProfitCents),
          companyFundedProviderCostCents,
          companyFundedProviderCostLabel: formatUsdCents(
            companyFundedProviderCostCents
          ),
          expensesCents,
          expensesLabel: formatUsdCents(expensesCents),
          netProfitCents,
          netProfitLabel: formatUsdCents(netProfitCents),
        };
      }
    );

    return {
      generatedAtLabel: formatGeneratedAt(now),
      periods,
    };
  }
);
