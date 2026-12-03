"use server";

import { revalidatePath } from "next/cache";
import { assertAdminPermission } from "@/app/lib/admin/adminPermissionAccess";
import {
  createAccountantNote,
  createBusinessExpense,
  deleteAccountantNote,
  deleteBusinessExpense,
  type RevenueAccountingMutationResult,
} from "@/app/lib/admin/revenueAccounting";
import { requireRole } from "@/app/lib/auth/session";

export type RevenueAccountingFormState = RevenueAccountingMutationResult | null;

function revalidateRevenue() {
  revalidatePath("/admin/revenue");
}

export async function createBusinessExpenseAction(
  _prev: RevenueAccountingFormState,
  formData: FormData
): Promise<RevenueAccountingFormState> {
  const admin = await requireRole("ADMIN");
  await assertAdminPermission(admin.id, "REVENUE_VIEW");
  const result = await createBusinessExpense({
    adminUserId: admin.id,
    titleRaw: formData.get("title"),
    categoryRaw: formData.get("category"),
    amountRaw: formData.get("amount"),
    incurredOnRaw: formData.get("incurredOn"),
    notesRaw: formData.get("notes"),
  });
  if (result.ok) revalidateRevenue();
  return result;
}

export async function deleteBusinessExpenseAction(
  _prev: RevenueAccountingFormState,
  formData: FormData
): Promise<RevenueAccountingFormState> {
  const admin = await requireRole("ADMIN");
  await assertAdminPermission(admin.id, "REVENUE_VIEW");
  const result = await deleteBusinessExpense({
    adminUserId: admin.id,
    expenseIdRaw: formData.get("expenseId"),
  });
  if (result.ok) revalidateRevenue();
  return result;
}

export async function createAccountantNoteAction(
  _prev: RevenueAccountingFormState,
  formData: FormData
): Promise<RevenueAccountingFormState> {
  const admin = await requireRole("ADMIN");
  await assertAdminPermission(admin.id, "REVENUE_VIEW");
  const result = await createAccountantNote({
    adminUserId: admin.id,
    noteDateRaw: formData.get("noteDate"),
    bodyRaw: formData.get("body"),
  });
  if (result.ok) revalidateRevenue();
  return result;
}

export async function deleteAccountantNoteAction(
  _prev: RevenueAccountingFormState,
  formData: FormData
): Promise<RevenueAccountingFormState> {
  const admin = await requireRole("ADMIN");
  await assertAdminPermission(admin.id, "REVENUE_VIEW");
  const result = await deleteAccountantNote({
    adminUserId: admin.id,
    noteIdRaw: formData.get("noteId"),
  });
  if (result.ok) revalidateRevenue();
  return result;
}
