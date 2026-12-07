import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRole } from "@/app/lib/auth/session";
import { getAdminOrderSupportTicketDetail } from "@/app/lib/support/orderSupportTicketAdmin";
import AdminSupportTicketActions from "@/app/components/admin/AdminSupportTicketActions";
import { AdminStatusPill } from "@/app/components/admin/ui";

export const dynamic = "force-dynamic";

export default async function AdminSupportTicketDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireRole("ADMIN");
  const { id } = await params;
  const ticket = await getAdminOrderSupportTicketDetail(id).catch(() => null);
  if (!ticket) notFound();

  return (
    <div className="mx-auto min-w-0 max-w-3xl space-y-6">
      <Link
        href="/admin/support-tickets"
        className="text-sm font-semibold text-[var(--accent-strong)] underline-offset-2 hover:underline"
      >
        ← Back to support tickets
      </Link>

      <header className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <AdminStatusPill value={ticket.statusLabel}>
            {ticket.statusLabel}
          </AdminStatusPill>
          <span className="text-xs font-semibold uppercase tracking-[0.08em] text-[var(--text-soft)]">
            {ticket.actorLabel}
          </span>
        </div>
        <h1 className="text-2xl font-bold tracking-tight">
          {ticket.subjectLabel}
        </h1>
        <p className="text-sm text-[var(--text-muted)]">
          Submitted {ticket.createdAtLabel}
        </p>
      </header>

      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] p-5">
        <h2 className="text-sm font-semibold text-[var(--heading)]">
          Order metadata
        </h2>
        <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs font-semibold uppercase text-[var(--text-soft)]">
              Order ID
            </dt>
            <dd className="mt-1 font-mono text-xs">{ticket.orderId}</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold uppercase text-[var(--text-soft)]">
              Plan
            </dt>
            <dd className="mt-1">{ticket.planName || "—"}</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold uppercase text-[var(--text-soft)]">
              ICCID
            </dt>
            <dd className="mt-1 font-mono text-xs">
              {ticket.iccid || "Not available"}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold uppercase text-[var(--text-soft)]">
              Submitter
            </dt>
            <dd className="mt-1">
              {ticket.submittedBy.name || ticket.submittedBy.email}
            </dd>
          </div>
          {ticket.refundAmountLabel ? (
            <div>
              <dt className="text-xs font-semibold uppercase text-[var(--text-soft)]">
                Refund amount (snapshot)
              </dt>
              <dd className="mt-1 font-semibold">{ticket.refundAmountLabel}</dd>
            </div>
          ) : null}
        </dl>
        <div className="mt-4">
          <p className="text-xs font-semibold uppercase text-[var(--text-soft)]">
            Original details
          </p>
          <p className="mt-1 whitespace-pre-wrap text-sm text-[var(--heading)]">
            {ticket.details}
          </p>
        </div>
      </section>

      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] p-5">
        <h2 className="text-sm font-semibold text-[var(--heading)]">
          Conversation
        </h2>
        <div className="mt-3 space-y-3">
          {ticket.messages.length === 0 ? (
            <p className="text-sm text-[var(--text-muted)]">No messages yet.</p>
          ) : (
            ticket.messages.map((msg) => (
              <div
                key={msg.id}
                className={`rounded-xl border px-3 py-2.5 text-sm ${
                  msg.isAdmin
                    ? "border-teal-500/30 bg-teal-500/10"
                    : "border-[var(--border)] bg-[var(--surface)]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--text-soft)]">
                    {msg.isAdmin
                      ? "Admin"
                      : ticket.actorLabel}
                  </p>
                  <p className="text-[11px] text-[var(--text-soft)]">
                    {msg.createdAtLabel}
                  </p>
                </div>
                <p className="mt-1.5 whitespace-pre-wrap text-[var(--heading)]">
                  {msg.body}
                </p>
              </div>
            ))
          )}
        </div>
      </section>

      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] p-5">
        <h2 className="text-sm font-semibold text-[var(--heading)]">
          Admin review
        </h2>
        <div className="mt-3">
          <AdminSupportTicketActions
            ticketId={ticket.id}
            isOpen={ticket.isOpen}
            isRefundSubject={ticket.isRefundSubject}
            currentStatus={ticket.status}
          />
        </div>
      </section>

      <p className="text-sm">
        <Link
          href={`/admin/orders/${encodeURIComponent(ticket.orderId)}`}
          className="font-semibold text-[var(--accent-strong)] underline-offset-2 hover:underline"
        >
          Open order in admin
        </Link>
      </p>
    </div>
  );
}
