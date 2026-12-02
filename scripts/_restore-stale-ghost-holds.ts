/**
 * One-off: dry-run / restore two ghost Wallet Holds via refundReservedFundsInTx.
 *
 * Usage:
 *   SNAPSHOT_ENV_FILE=.env.production npx tsx -r ./scripts/smoke-stubs/register.cjs scripts/_restore-stale-ghost-holds.ts --dry-run
 *   SNAPSHOT_ENV_FILE=.env.production npx tsx -r ./scripts/smoke-stubs/register.cjs scripts/_restore-stale-ghost-holds.ts --execute
 */
import fs from "fs";
import path from "path";
import { loadEnvConfig } from "@next/env";

const TARGET_PURCHASE_IDS = [
  "cmsjf1y98001xtti0o4ob1de0",
  "cmtrkp6sf0001kt04yqwzwr7e",
] as const;

function loadEnvFile(file: string) {
  const text = fs.readFileSync(file, "utf8");
  for (const line of text.split(/\r?\n/)) {
    if (!line || line.trim().startsWith("#")) continue;
    const m = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    if (!m) continue;
    let v = m[2].trim();
    if (
      (v.startsWith('"') && v.endsWith('"')) ||
      (v.startsWith("'") && v.endsWith("'"))
    ) {
      v = v.slice(1, -1);
    }
    process.env[m[1]] = v;
  }
}

function maskEmail(email: string | null | undefined): string | null {
  const e = String(email || "").trim();
  if (!e.includes("@")) return e ? "(set)" : null;
  const [u, d] = e.split("@");
  return (u.slice(0, 2) || "*") + "***@" + d;
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return "unparsed";
  }
}

async function main() {
  // Load production (or SNAPSHOT_ENV_FILE) BEFORE importing prisma modules.
  loadEnvConfig(process.cwd());
  const envFile =
    process.env.SNAPSHOT_ENV_FILE ||
    path.join(process.cwd(), ".env.production");
  loadEnvFile(envFile);

  // Interactive Prisma transactions are unreliable on Neon pooler; prefer DIRECT_URL.
  const direct = (process.env.DIRECT_URL || "").trim();
  if (direct) {
    process.env.DATABASE_URL = direct;
  }

  const mode = process.argv.includes("--execute")
    ? "execute"
    : process.argv.includes("--dry-run")
      ? "dry-run"
      : null;
  if (!mode) {
    console.error("Pass --dry-run or --execute");
    process.exit(2);
  }

  const { Role, WalletEsimPurchaseStatus } = await import("@prisma/client");
  const { prisma } = await import("@/app/lib/db");
  const { refundReservedFundsInTx } = await import(
    "@/app/lib/esim/walletPurchase"
  );
  const { scheduleWalletTransactionNotification } = await import(
    "@/app/lib/wallet/transactionNotification"
  );

  const OPEN_STATUSES = [
    WalletEsimPurchaseStatus.FUNDS_RESERVED,
    WalletEsimPurchaseStatus.AWAITING_GATEWAY_PAYMENT,
    WalletEsimPurchaseStatus.RECONCILIATION_REQUIRED,
  ];

  async function snapshotPurchase(id: string) {
    const purchase = await prisma.walletEsimPurchase.findUnique({
      where: { id },
      select: {
        id: true,
        status: true,
        walletAppliedCents: true,
        gatewayAmountCents: true,
        priceCents: true,
        currency: true,
        debitTransactionId: true,
        refundTransactionId: true,
        orderId: true,
        providerOrderId: true,
        providerResultKind: true,
        customerUserId: true,
        customer: {
          select: {
            id: true,
            name: true,
            email: true,
            deletedAt: true,
            role: true,
          },
        },
        debitTransaction: {
          select: {
            id: true,
            type: true,
            status: true,
            amountCents: true,
            idempotencyKey: true,
          },
        },
      },
    });
    if (!purchase) return null;

    const wallet = await prisma.walletAccount.findUnique({
      where: { userId: purchase.customerUserId },
      select: {
        id: true,
        balanceCents: true,
        currency: true,
        version: true,
      },
    });

    const releaseKey = purchase.debitTransactionId
      ? `release_gw_${purchase.id}_${purchase.debitTransactionId}`.slice(0, 128)
      : `release_gw_${purchase.id}`.slice(0, 128);

    const existingRelease = await prisma.walletTransaction.findUnique({
      where: { idempotencyKey: releaseKey },
      select: {
        id: true,
        type: true,
        status: true,
        amountCents: true,
        idempotencyKey: true,
      },
    });

    return {
      purchase: {
        id: purchase.id,
        status: purchase.status,
        priceCents: purchase.priceCents,
        walletAppliedCents: purchase.walletAppliedCents,
        gatewayAmountCents: purchase.gatewayAmountCents,
        currency: purchase.currency,
        debitTransactionId: purchase.debitTransactionId,
        refundTransactionId: purchase.refundTransactionId,
        orderId: purchase.orderId,
        providerOrderId: purchase.providerOrderId ? "(set)" : null,
        providerResultKind: purchase.providerResultKind,
        customer: {
          id: purchase.customer.id,
          name: purchase.customer.name,
          emailMasked: maskEmail(purchase.customer.email),
          deletedAt: purchase.customer.deletedAt,
          role: purchase.customer.role,
        },
        debit: purchase.debitTransaction,
      },
      wallet,
      releaseKey,
      existingRelease,
      preview: {
        wouldCall: "refundReservedFundsInTx",
        restoreReady: true,
        assisted: true,
        priceCents: purchase.walletAppliedCents,
        customerUserId: purchase.customerUserId,
        expectedPurchaseAfter: "READY",
        expectedDebitLinkAfter: null,
        expectedWalletBalanceAfter:
          (wallet?.balanceCents ?? 0) +
          (existingRelease ? 0 : purchase.walletAppliedCents),
        expectedCreditCents: existingRelease ? 0 : purchase.walletAppliedCents,
        expectedOutcome: existingRelease ? "linked_existing" : "created",
        blockers: [
          ...(purchase.orderId ? ["has_orderId"] : []),
          ...(purchase.providerOrderId ? ["has_providerOrderId"] : []),
          ...(purchase.providerResultKind === "success"
            ? ["providerResultKind_success"]
            : []),
          ...(purchase.walletAppliedCents <= 0
            ? ["walletAppliedCents_lte_0"]
            : []),
          ...(![
            "AWAITING_GATEWAY_PAYMENT",
            "FUNDS_RESERVED",
            "PROVIDER_PENDING",
          ].includes(purchase.status)
            ? [`status_${purchase.status}_not_releasable`]
            : []),
        ],
      },
    };
  }

  async function countOpenHolds() {
    return prisma.walletEsimPurchase.count({
      where: {
        refundTransactionId: null,
        walletAppliedCents: { gt: 0 },
        status: { in: OPEN_STATUSES },
      },
    });
  }

  try {
    const admin = await prisma.user.findFirst({
      where: { role: Role.ADMIN, deletedAt: null },
      orderBy: { createdAt: "asc" },
      select: { id: true, name: true, email: true },
    });
    if (!admin) {
      throw new Error("No ADMIN user found for assisted actorUserId");
    }

    const beforeOpen = await countOpenHolds();
    const before = [];
    for (const id of TARGET_PURCHASE_IDS) {
      before.push(await snapshotPurchase(id));
    }

    const preview = {
      mode,
      envFile: path.basename(envFile),
      dbHost: hostOf(process.env.DATABASE_URL || ""),
      adminActor: {
        id: admin.id,
        name: admin.name,
        emailMasked: maskEmail(admin.email),
      },
      openHoldsBefore: beforeOpen,
      targets: before,
    };

    if (mode === "dry-run") {
      console.log(JSON.stringify({ ...preview, executed: false }, null, 2));
      return;
    }

    const results = [];
    for (const snap of before) {
      if (!snap) {
        results.push({ ok: false, error: "purchase_missing" });
        continue;
      }
      if (snap.preview.blockers.length > 0) {
        results.push({
          purchaseId: snap.purchase.id,
          ok: false,
          error: "blocked",
          blockers: snap.preview.blockers,
        });
        continue;
      }

      let outcome: string | null = null;
      let refundTransactionId: string | null = null;
      await prisma.$transaction(
        async (tx) => {
          const result = await refundReservedFundsInTx(tx, {
            purchaseId: snap.purchase.id,
            customerUserId: snap.purchase.customer.id,
            actorUserId: admin.id,
            assisted: true,
            priceCents: snap.purchase.walletAppliedCents,
            restoreReady: true,
          });
          outcome = result.outcome;
          refundTransactionId = result.refundTransactionId;
        },
        { maxWait: 15_000, timeout: 45_000 }
      );

      if (refundTransactionId) {
        scheduleWalletTransactionNotification(refundTransactionId);
      }

      results.push({
        purchaseId: snap.purchase.id,
        ok: true,
        outcome,
        refundTransactionId,
      });
    }

    const after = [];
    for (const id of TARGET_PURCHASE_IDS) {
      after.push(await snapshotPurchase(id));
    }
    const afterOpen = await countOpenHolds();

    console.log(
      JSON.stringify(
        {
          mode,
          envFile: path.basename(envFile),
          dbHost: hostOf(process.env.DATABASE_URL || ""),
          adminActor: preview.adminActor,
          openHoldsBefore: beforeOpen,
          openHoldsAfter: afterOpen,
          results,
          before,
          after,
          executed: true,
        },
        null,
        2
      )
    );

    if (afterOpen !== 0) {
      process.exitCode = 1;
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(
    "restore_failed",
    e instanceof Error ? e.message.slice(0, 400) : String(e).slice(0, 400)
  );
  process.exit(1);
});
