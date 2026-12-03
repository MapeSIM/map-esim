/**
 * Offline QA for Admin Revenue Dashboard (+ profit / expenses / notes).
 * Does not query Prisma, mutate money, or call providers.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  REVENUE_PERIOD_LABELS,
  buildRevenuePeriodBounds,
  utcDayStart,
} from "../app/lib/admin/revenueOverviewShared";
import {
  BUSINESS_EXPENSE_CATEGORIES,
  BUSINESS_EXPENSE_CATEGORY_LABELS,
  formatUtcDateOnly,
  isBusinessExpenseCategoryName,
  parseUtcDateOnly,
} from "../app/lib/admin/revenueAccountingShared";

const root = join(__dirname, "..");

function read(rel: string): string {
  return readFileSync(join(root, rel), "utf8");
}

function main() {
  const now = new Date(Date.UTC(2026, 8, 11, 15, 30, 0)); // 11 Sep 2026
  const today = utcDayStart(now);
  assert.equal(today.toISOString(), "2026-09-11T00:00:00.000Z");

  const bounds = buildRevenuePeriodBounds(now);
  assert.equal(bounds.today.gte?.toISOString(), "2026-09-11T00:00:00.000Z");
  assert.equal(bounds.today.lt, undefined);
  assert.equal(bounds.yesterday.gte?.toISOString(), "2026-09-10T00:00:00.000Z");
  assert.equal(bounds.yesterday.lt?.toISOString(), "2026-09-11T00:00:00.000Z");
  assert.equal(bounds.last7Days.gte?.toISOString(), "2026-09-05T00:00:00.000Z");
  assert.equal(bounds.last30Days.gte?.toISOString(), "2026-08-13T00:00:00.000Z");
  assert.deepEqual(bounds.allTime, {});
  assert.equal(REVENUE_PERIOD_LABELS.today, "Today");
  assert.equal(REVENUE_PERIOD_LABELS.allTime, "All time");
  console.log("PASS period_windows_utc");

  const lib = read("app/lib/admin/revenueOverview.ts");
  assert.match(lib, /import "server-only"/);
  assert.match(lib, /export async function getAdminRevenueOverview/);
  assert.match(lib, /\$transaction\(/);
  assert.ok(
    !/\$transaction\(\s*async/.test(lib),
    "must not use interactive $transaction(async …)"
  );
  assert.ok(
    !/Promise\.all\(\[/.test(lib),
    "revenue overview must not fan-out parallel Prisma queries"
  );
  assert.match(lib, /from "@\/app\/lib\/admin\/revenueOverviewShared"/);
  assert.match(lib, /WalletEsimPurchaseStatus\.COMPLETED/);
  assert.match(lib, /PartnerEsimPurchaseStatus\.COMPLETED/);
  assert.match(lib, /priceCents/);
  assert.match(lib, /partnerChargeCents/);
  assert.match(lib, /COMPANY_FUNDED/);
  assert.doesNotMatch(lib, /_sum:\s*\{\s*providerAmount/);
  // Catalog revenue overview must keep provider cost out of revenue totals.
  assert.doesNotMatch(lib, /_sum:\s*\{\s*providerCostCents/);
  assert.doesNotMatch(lib, /providerCostCents/);
  assert.match(lib, /OrderStatus\.PENDING/);
  assert.match(lib, /OrderStatus\.FAILED/);
  assert.match(lib, /OrderStatus\.COMPLETED/);
  console.log("PASS revenue_lib_gates");

  const shared = read("app/lib/admin/revenueOverviewShared.ts");
  assert.match(shared, /export function buildRevenuePeriodBounds/);
  assert.match(shared, /export function utcDayStart/);
  assert.doesNotMatch(shared, /from "@prisma\/client"|import "server-only"|process\.env/);
  console.log("PASS revenue_shared_offline");

  const profitLib = read("app/lib/admin/revenueProfitOverview.ts");
  assert.match(profitLib, /import "server-only"/);
  assert.match(profitLib, /export async function getAdminProfitOverview/);
  assert.match(profitLib, /\$transaction\(/);
  assert.ok(
    !/\$transaction\(\s*async/.test(profitLib),
    "profit overview must not use interactive $transaction(async …)"
  );
  assert.ok(
    !/Promise\.all\(\[/.test(profitLib),
    "profit overview must not fan-out parallel Prisma queries"
  );
  assert.match(profitLib, /walletAppliedCents/);
  assert.match(profitLib, /gatewayAmountCents/);
  assert.match(profitLib, /providerCostCents/);
  assert.match(profitLib, /partnerChargeCents/);
  assert.match(profitLib, /AdminPackageAssignmentStatus\.COMPLETED/);
  assert.match(profitLib, /businessExpense/);
  assert.match(profitLib, /customerMissingProviderCostCount|providerCostCents:\s*null/);
  assert.match(profitLib, /combinedGrossProfitCents|netProfitCents/);
  assert.doesNotMatch(profitLib, /persistGuestOrder|displayAmount/);
  console.log("PASS profit_lib_gates");

  const accountingShared = read("app/lib/admin/revenueAccountingShared.ts");
  assert.match(accountingShared, /BUSINESS_EXPENSE_CATEGORIES/);
  assert.match(accountingShared, /parseUtcDateOnly/);
  assert.doesNotMatch(
    accountingShared,
    /from "@prisma\/client"|import "server-only"|process\.env/
  );
  assert.equal(isBusinessExpenseCategoryName("VPS_HOSTING"), true);
  assert.equal(isBusinessExpenseCategoryName("NOPE"), false);
  assert.equal(BUSINESS_EXPENSE_CATEGORIES.length, 5);
  assert.equal(BUSINESS_EXPENSE_CATEGORY_LABELS.DOMAIN, "Domain");
  const parsed = parseUtcDateOnly("2026-09-11");
  assert.ok(parsed);
  assert.equal(parsed.toISOString(), "2026-09-11T00:00:00.000Z");
  assert.equal(parseUtcDateOnly("2026-02-30"), null);
  assert.equal(formatUtcDateOnly(parsed), "2026-09-11");
  console.log("PASS accounting_shared_offline");

  const accountingLib = read("app/lib/admin/revenueAccounting.ts");
  assert.match(accountingLib, /import "server-only"/);
  assert.match(accountingLib, /createBusinessExpense/);
  assert.match(accountingLib, /createAccountantNote/);
  assert.match(accountingLib, /parsePositiveUsdCentsRaw/);
  assert.match(accountingLib, /amountCents/);
  console.log("PASS accounting_lib_gates");

  const actions = read("app/lib/admin/revenueAccountingActions.ts");
  assert.match(actions, /"use server"/);
  assert.match(actions, /assertAdminPermission\(admin\.id, "REVENUE_VIEW"\)/);
  assert.match(actions, /createBusinessExpenseAction/);
  assert.match(actions, /createAccountantNoteAction/);
  assert.match(actions, /revalidatePath\("\/admin\/revenue"\)/);
  console.log("PASS accounting_actions_gates");

  const page = read("app/admin/revenue/page.tsx");
  assert.match(page, /getAdminRevenueOverview/);
  assert.match(page, /getAdminProfitOverview/);
  assert.match(page, /listRevenueAccounting/);
  assert.match(page, /Customer revenue/);
  assert.match(page, /Partner revenue/);
  assert.match(page, /Profit breakdown/);
  assert.match(page, /Customer collected/);
  assert.match(page, /Customer gross profit/);
  assert.match(page, /Partner gross profit/);
  assert.match(page, /Combined gross profit/);
  assert.match(page, /Company-funded provider cost/);
  assert.match(page, /Net profit/);
  assert.match(page, /RevenueExpensesPanel/);
  assert.match(page, /RevenueAccountantNotesPanel/);
  assert.match(page, /Total orders/);
  assert.match(page, /Completed orders/);
  assert.match(page, /Pending orders/);
  assert.match(page, /Failed orders/);
  assert.match(page, /customerRevenueLabel/);
  assert.match(page, /partnerRevenueLabel/);
  assert.doesNotMatch(page, /provider cost as revenue/i);
  console.log("PASS revenue_page_ui");

  const panels = read("app/components/admin/RevenueAccountingPanels.tsx");
  assert.match(panels, /"use client"/);
  assert.match(panels, /createBusinessExpenseAction/);
  assert.match(panels, /createAccountantNoteAction/);
  assert.match(panels, /BUSINESS_EXPENSE_CATEGORIES/);
  console.log("PASS accounting_panels_ui");

  const schema = read("prisma/schema.prisma");
  assert.match(schema, /enum BusinessExpenseCategory/);
  assert.match(schema, /model BusinessExpense/);
  assert.match(schema, /model AccountantNote/);
  assert.match(schema, /amountCents\s+Int/);
  assert.match(schema, /BusinessExpenseCreatedByAdmin/);
  assert.match(schema, /AccountantNoteCreatedByAdmin/);
  console.log("PASS schema_models");

  const migration = read(
    "prisma/migrations/20261203120000_add_revenue_accounting_expense_notes/migration.sql"
  );
  assert.match(migration, /CREATE TYPE "BusinessExpenseCategory"/);
  assert.match(migration, /CREATE TABLE "BusinessExpense"/);
  assert.match(migration, /CREATE TABLE "AccountantNote"/);
  console.log("PASS migration_sql");

  const nav = read("app/components/admin/AdminNav.tsx");
  assert.match(nav, /href: "\/admin\/revenue"/);
  assert.match(nav, /label: "Revenue"/);
  console.log("PASS revenue_nav");

  const pkg = read("package.json");
  assert.match(pkg, /qa:admin-revenue/);
  console.log("PASS package_script");

  console.log("ALL_QA_PASSED=admin-revenue");
}

main();
