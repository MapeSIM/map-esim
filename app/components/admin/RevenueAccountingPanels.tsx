"use client";

import { useActionState, useEffect, useRef } from "react";
import {
  createAccountantNoteAction,
  createBusinessExpenseAction,
  deleteAccountantNoteAction,
  deleteBusinessExpenseAction,
  type RevenueAccountingFormState,
} from "@/app/lib/admin/revenueAccountingActions";
import {
  BUSINESS_EXPENSE_CATEGORIES,
  BUSINESS_EXPENSE_CATEGORY_LABELS,
  formatUtcDateOnly,
} from "@/app/lib/admin/revenueAccountingShared";
import type {
  AdminAccountantNoteRow,
  AdminExpenseRow,
} from "@/app/lib/admin/revenueAccounting";

function FormMessage({ state }: { state: RevenueAccountingFormState }) {
  if (!state) return null;
  if (state.ok) {
    return (
      <p
        className="mt-2 text-sm font-medium text-[var(--accent-strong)]"
        role="status"
      >
        {state.message}
      </p>
    );
  }
  return (
    <p className="mt-2 text-sm font-medium text-[var(--danger-text)]" role="alert">
      {state.error}
    </p>
  );
}

const fieldClass =
  "min-h-11 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--page-bg)] px-3 py-2 text-sm text-[var(--heading)] outline-none focus:border-[var(--accent-strong)]";
const labelClass =
  "mb-1 block text-xs font-semibold uppercase tracking-[0.08em] text-[var(--text-soft)]";
const buttonClass =
  "inline-flex min-h-11 items-center justify-center rounded-xl bg-[var(--accent-strong)] px-4 text-sm font-bold text-[var(--accent-ink)] disabled:cursor-not-allowed disabled:opacity-60";
const dangerButtonClass =
  "inline-flex min-h-9 items-center justify-center rounded-lg border border-[var(--danger-border)] bg-[var(--danger-bg)] px-3 text-xs font-semibold text-[var(--danger-text)] disabled:opacity-60";

export function RevenueExpensesPanel({
  expenses,
}: {
  expenses: AdminExpenseRow[];
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [createState, createAction, createPending] = useActionState(
    createBusinessExpenseAction,
    null
  );
  const [deleteState, deleteAction, deletePending] = useActionState(
    deleteBusinessExpenseAction,
    null
  );
  const today = formatUtcDateOnly(new Date());

  useEffect(() => {
    if (createState?.ok) {
      formRef.current?.reset();
    }
  }, [createState]);

  return (
    <section
      className="space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] px-4 py-4"
      aria-labelledby="admin-expenses-heading"
    >
      <div>
        <h3
          id="admin-expenses-heading"
          className="text-sm font-semibold text-[var(--heading)]"
        >
          Business expenses
        </h3>
        <p className="mt-1 text-xs text-[var(--text-muted)]">
          Record operating costs in USD. Period net profit subtracts expenses by
          incurred date.
        </p>
      </div>

      <form ref={formRef} action={createAction} className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label htmlFor="expense-title" className={labelClass}>
            Title
          </label>
          <input
            id="expense-title"
            name="title"
            required
            maxLength={120}
            placeholder="e.g. Hostinger VPS"
            className={fieldClass}
            disabled={createPending}
          />
        </div>
        <div>
          <label htmlFor="expense-category" className={labelClass}>
            Category
          </label>
          <select
            id="expense-category"
            name="category"
            required
            className={fieldClass}
            disabled={createPending}
            defaultValue="VPS_HOSTING"
          >
            {BUSINESS_EXPENSE_CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {BUSINESS_EXPENSE_CATEGORY_LABELS[category]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="expense-amount" className={labelClass}>
            Amount (USD)
          </label>
          <input
            id="expense-amount"
            name="amount"
            required
            inputMode="decimal"
            placeholder="25.00"
            className={fieldClass}
            disabled={createPending}
          />
        </div>
        <div>
          <label htmlFor="expense-date" className={labelClass}>
            Incurred on
          </label>
          <input
            id="expense-date"
            name="incurredOn"
            type="date"
            required
            defaultValue={today}
            className={fieldClass}
            disabled={createPending}
          />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="expense-notes" className={labelClass}>
            Notes (optional)
          </label>
          <textarea
            id="expense-notes"
            name="notes"
            rows={2}
            maxLength={1000}
            className={fieldClass}
            disabled={createPending}
          />
        </div>
        <div className="sm:col-span-2">
          <button type="submit" className={buttonClass} disabled={createPending}>
            {createPending ? "Saving…" : "Add expense"}
          </button>
          <FormMessage state={createState} />
          <FormMessage state={deleteState} />
        </div>
      </form>

      {expenses.length === 0 ? (
        <p className="text-sm text-[var(--text-muted)]">No expenses recorded yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--border)] text-xs uppercase tracking-[0.08em] text-[var(--text-soft)]">
                <th className="py-2 pr-3 font-semibold">Date</th>
                <th className="py-2 pr-3 font-semibold">Title</th>
                <th className="py-2 pr-3 font-semibold">Category</th>
                <th className="py-2 pr-3 font-semibold">Amount</th>
                <th className="py-2 font-semibold"> </th>
              </tr>
            </thead>
            <tbody>
              {expenses.map((row) => (
                <tr
                  key={row.id}
                  className="border-b border-[var(--border)] last:border-b-0"
                >
                  <td className="py-2.5 pr-3 text-[var(--text-muted)]">
                    {row.incurredOnLabel}
                  </td>
                  <td className="py-2.5 pr-3 font-medium text-[var(--heading)]">
                    {row.title}
                    {row.notes ? (
                      <span className="mt-0.5 block text-xs font-normal text-[var(--text-muted)]">
                        {row.notes}
                      </span>
                    ) : null}
                  </td>
                  <td className="py-2.5 pr-3 text-[var(--heading)]">
                    {row.categoryLabel}
                  </td>
                  <td className="py-2.5 pr-3 font-semibold text-[var(--heading)]">
                    {row.amountLabel}
                  </td>
                  <td className="py-2.5">
                    <form action={deleteAction}>
                      <input type="hidden" name="expenseId" value={row.id} />
                      <button
                        type="submit"
                        className={dangerButtonClass}
                        disabled={deletePending}
                      >
                        Delete
                      </button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export function RevenueAccountantNotesPanel({
  notes,
}: {
  notes: AdminAccountantNoteRow[];
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [createState, createAction, createPending] = useActionState(
    createAccountantNoteAction,
    null
  );
  const [deleteState, deleteAction, deletePending] = useActionState(
    deleteAccountantNoteAction,
    null
  );
  const today = formatUtcDateOnly(new Date());

  useEffect(() => {
    if (createState?.ok) {
      formRef.current?.reset();
    }
  }, [createState]);

  return (
    <section
      className="space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] px-4 py-4"
      aria-labelledby="admin-accountant-notes-heading"
    >
      <div>
        <h3
          id="admin-accountant-notes-heading"
          className="text-sm font-semibold text-[var(--heading)]"
        >
          Accountant / bookkeeping notes
        </h3>
        <p className="mt-1 text-xs text-[var(--text-muted)]">
          Free-form notes for bookkeeping context. Notes do not change profit
          totals.
        </p>
      </div>

      <form ref={formRef} action={createAction} className="grid gap-3">
        <div>
          <label htmlFor="note-date" className={labelClass}>
            Note date
          </label>
          <input
            id="note-date"
            name="noteDate"
            type="date"
            required
            defaultValue={today}
            className={fieldClass}
            disabled={createPending}
          />
        </div>
        <div>
          <label htmlFor="note-body" className={labelClass}>
            Note
          </label>
          <textarea
            id="note-body"
            name="body"
            required
            rows={3}
            maxLength={4000}
            placeholder="e.g. Reconciled Simpaisa settlement for March."
            className={fieldClass}
            disabled={createPending}
          />
        </div>
        <div>
          <button type="submit" className={buttonClass} disabled={createPending}>
            {createPending ? "Saving…" : "Add note"}
          </button>
          <FormMessage state={createState} />
          <FormMessage state={deleteState} />
        </div>
      </form>

      {notes.length === 0 ? (
        <p className="text-sm text-[var(--text-muted)]">No accountant notes yet.</p>
      ) : (
        <ul className="space-y-3">
          {notes.map((row) => (
            <li
              key={row.id}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[var(--text-soft)]">
                    {row.noteDateLabel} · {row.createdByLabel}
                  </p>
                  <p className="mt-1 whitespace-pre-wrap text-sm text-[var(--heading)]">
                    {row.body}
                  </p>
                  <p className="mt-1 text-xs text-[var(--text-muted)]">
                    Saved {row.createdAtLabel}
                  </p>
                </div>
                <form action={deleteAction}>
                  <input type="hidden" name="noteId" value={row.id} />
                  <button
                    type="submit"
                    className={dangerButtonClass}
                    disabled={deletePending}
                  >
                    Delete
                  </button>
                </form>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
