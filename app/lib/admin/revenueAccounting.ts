/**
 * Admin revenue accounting — expenses + accountant notes (integer USD cents).
 */
import "server-only";

import {
  BusinessExpenseCategory,
  Prisma,
  type BusinessExpense,
  type AccountantNote,
} from "@prisma/client";
import { prisma } from "@/app/lib/db";
import {
  ACCOUNTANT_NOTE_BODY_MAX,
  BUSINESS_EXPENSE_CATEGORY_LABELS,
  BUSINESS_EXPENSE_MAX_CENTS,
  BUSINESS_EXPENSE_MIN_CENTS,
  BUSINESS_EXPENSE_NOTES_MAX,
  BUSINESS_EXPENSE_TITLE_MAX,
  formatUtcDateOnly,
  isBusinessExpenseCategoryName,
  parseUtcDateOnly,
  type BusinessExpenseCategoryName,
} from "@/app/lib/admin/revenueAccountingShared";
import { parsePositiveUsdCentsRaw } from "@/app/lib/wallet/amount";
import { formatUsdCents } from "@/app/lib/wallet/display";

export type AdminExpenseRow = {
  id: string;
  title: string;
  category: BusinessExpenseCategoryName;
  categoryLabel: string;
  amountCents: number;
  amountLabel: string;
  incurredOnLabel: string;
  notes: string | null;
  createdByLabel: string;
  createdAtLabel: string;
};

export type AdminAccountantNoteRow = {
  id: string;
  noteDateLabel: string;
  body: string;
  createdByLabel: string;
  createdAtLabel: string;
};

export type RevenueAccountingLists = {
  expenses: AdminExpenseRow[];
  notes: AdminAccountantNoteRow[];
};

export type RevenueAccountingMutationResult =
  | { ok: true; message: string }
  | { ok: false; error: string };

const EXPENSE_LIST_LIMIT = 40;
const NOTE_LIST_LIMIT = 40;

function formatCreatedAt(date: Date): string {
  return (
    new Intl.DateTimeFormat("en-GB", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "UTC",
    }).format(date) + " UTC"
  );
}

function mapExpense(
  row: BusinessExpense & {
    createdBy: { name: string; email: string };
  }
): AdminExpenseRow {
  const category = row.category as BusinessExpenseCategoryName;
  return {
    id: row.id,
    title: row.title,
    category,
    categoryLabel: BUSINESS_EXPENSE_CATEGORY_LABELS[category] ?? category,
    amountCents: row.amountCents,
    amountLabel: formatUsdCents(row.amountCents),
    incurredOnLabel: formatUtcDateOnly(row.incurredOn),
    notes: row.notes,
    createdByLabel: row.createdBy.name || row.createdBy.email,
    createdAtLabel: formatCreatedAt(row.createdAt),
  };
}

function mapNote(
  row: AccountantNote & {
    createdBy: { name: string; email: string };
  }
): AdminAccountantNoteRow {
  return {
    id: row.id,
    noteDateLabel: formatUtcDateOnly(row.noteDate),
    body: row.body,
    createdByLabel: row.createdBy.name || row.createdBy.email,
    createdAtLabel: formatCreatedAt(row.createdAt),
  };
}

/** Recent expenses + notes for the revenue page. Call after REVENUE_VIEW. */
export async function listRevenueAccounting(
  limits: { expenses?: number; notes?: number } = {}
): Promise<RevenueAccountingLists> {
  const expenseTake = Math.min(
    EXPENSE_LIST_LIMIT,
    Math.max(1, limits.expenses ?? EXPENSE_LIST_LIMIT)
  );
  const noteTake = Math.min(
    NOTE_LIST_LIMIT,
    Math.max(1, limits.notes ?? NOTE_LIST_LIMIT)
  );

  const [expenses, notes] = await prisma.$transaction([
    prisma.businessExpense.findMany({
      orderBy: [{ incurredOn: "desc" }, { createdAt: "desc" }],
      take: expenseTake,
      include: {
        createdBy: { select: { name: true, email: true } },
      },
    }),
    prisma.accountantNote.findMany({
      orderBy: [{ noteDate: "desc" }, { createdAt: "desc" }],
      take: noteTake,
      include: {
        createdBy: { select: { name: true, email: true } },
      },
    }),
  ]);

  return {
    expenses: expenses.map(mapExpense),
    notes: notes.map(mapNote),
  };
}

export async function createBusinessExpense(input: {
  adminUserId: string;
  titleRaw: unknown;
  categoryRaw: unknown;
  amountRaw: unknown;
  incurredOnRaw: unknown;
  notesRaw: unknown;
}): Promise<RevenueAccountingMutationResult> {
  const title = String(input.titleRaw ?? "")
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, BUSINESS_EXPENSE_TITLE_MAX);
  if (title.length < 2) {
    return { ok: false, error: "Enter an expense title (at least 2 characters)." };
  }

  const categoryRaw = String(input.categoryRaw ?? "").trim();
  if (!isBusinessExpenseCategoryName(categoryRaw)) {
    return { ok: false, error: "Select a valid expense category." };
  }

  const amountParsed = parsePositiveUsdCentsRaw(input.amountRaw);
  if (!amountParsed.ok) return { ok: false, error: amountParsed.error };
  if (
    amountParsed.cents < BUSINESS_EXPENSE_MIN_CENTS ||
    amountParsed.cents > BUSINESS_EXPENSE_MAX_CENTS
  ) {
    return {
      ok: false,
      error: "Expense amount must be between $0.01 and $1,000,000.00.",
    };
  }

  const incurredOn = parseUtcDateOnly(input.incurredOnRaw);
  if (!incurredOn) {
    return { ok: false, error: "Enter a valid expense date (YYYY-MM-DD)." };
  }

  let notes: string | null = null;
  const notesText = String(input.notesRaw ?? "").trim();
  if (notesText) {
    if (notesText.length > BUSINESS_EXPENSE_NOTES_MAX) {
      return {
        ok: false,
        error: `Notes must be at most ${BUSINESS_EXPENSE_NOTES_MAX} characters.`,
      };
    }
    notes = notesText;
  }

  try {
    await prisma.businessExpense.create({
      data: {
        title,
        category: categoryRaw as BusinessExpenseCategory,
        amountCents: amountParsed.cents,
        currency: "USD",
        incurredOn,
        notes,
        createdByUserId: input.adminUserId,
      },
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      return { ok: false, error: "Unable to save expense. Please try again." };
    }
    throw error;
  }

  return { ok: true, message: "Expense recorded." };
}

export async function deleteBusinessExpense(input: {
  adminUserId: string;
  expenseIdRaw: unknown;
}): Promise<RevenueAccountingMutationResult> {
  const id = String(input.expenseIdRaw ?? "").trim();
  if (!id || id.length > 64) {
    return { ok: false, error: "Invalid expense." };
  }

  const deleted = await prisma.businessExpense.deleteMany({
    where: { id },
  });
  if (deleted.count === 0) {
    return { ok: false, error: "Expense not found." };
  }
  return { ok: true, message: "Expense deleted." };
}

export async function createAccountantNote(input: {
  adminUserId: string;
  noteDateRaw: unknown;
  bodyRaw: unknown;
}): Promise<RevenueAccountingMutationResult> {
  const noteDate = parseUtcDateOnly(input.noteDateRaw);
  if (!noteDate) {
    return { ok: false, error: "Enter a valid note date (YYYY-MM-DD)." };
  }

  const body = String(input.bodyRaw ?? "").trim();
  if (body.length < 2) {
    return { ok: false, error: "Enter a note (at least 2 characters)." };
  }
  if (body.length > ACCOUNTANT_NOTE_BODY_MAX) {
    return {
      ok: false,
      error: `Note must be at most ${ACCOUNTANT_NOTE_BODY_MAX} characters.`,
    };
  }

  try {
    await prisma.accountantNote.create({
      data: {
        noteDate,
        body,
        createdByUserId: input.adminUserId,
      },
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      return { ok: false, error: "Unable to save note. Please try again." };
    }
    throw error;
  }

  return { ok: true, message: "Accountant note saved." };
}

export async function deleteAccountantNote(input: {
  adminUserId: string;
  noteIdRaw: unknown;
}): Promise<RevenueAccountingMutationResult> {
  const id = String(input.noteIdRaw ?? "").trim();
  if (!id || id.length > 64) {
    return { ok: false, error: "Invalid note." };
  }

  const deleted = await prisma.accountantNote.deleteMany({
    where: { id },
  });
  if (deleted.count === 0) {
    return { ok: false, error: "Note not found." };
  }
  return { ok: true, message: "Note deleted." };
}
