/**
 * Order Support Ticket ("Raise issue") — create + read.
 * Never credits a wallet on create. Refund subjects need Admin Approve.
 */
import "server-only";

import {
  OrderSupportTicketActor,
  OrderSupportTicketMessageSender,
  OrderSupportTicketStatus,
  OrderSupportTicketSubject,
  PartnerEsimPurchaseStatus,
  Prisma,
  Role,
} from "@prisma/client";
import { writeAuditLog } from "@/app/lib/auth/audit";
import {
  isPrismaTransientError,
  prisma,
  withPrismaRetry,
} from "@/app/lib/db";
import { sendSupportTicketSubmitterReplyAdminAlert } from "@/app/lib/email/supportTicketNotifications";
import { resolveOrderIccidPlaintext } from "@/app/lib/orders/orderIccidResolve";
import { requireActivePartnerActor } from "@/app/lib/partner/partnerAccess";
import {
  isOrderSupportTicketOpenStatus,
  isOrderSupportTicketSubject,
  ORDER_SUPPORT_AUDIT,
  ORDER_SUPPORT_DETAILS_MAX,
  orderSupportStatusLabel,
  orderSupportSubjectLabel,
} from "@/app/lib/support/orderSupportTicketConstants";
import {
  listOrderSupportTicketMessages,
  sanitizeSupportTicketMessageBody,
  submitterMessageSenderRole,
  type SupportTicketMessageView,
} from "@/app/lib/support/orderSupportTicketMessages";
import { formatWalletDateTime } from "@/app/lib/wallet/display";

export class OrderSupportTicketError extends Error {
  readonly code:
    | "UNAVAILABLE"
    | "FORBIDDEN"
    | "ORDER_UNAVAILABLE"
    | "INVALID_SUBJECT"
    | "INVALID_DETAILS"
    | "INVALID_MESSAGE"
    | "ALREADY_OPEN"
    | "INVALID_STATE"
    | "NOT_FOUND";

  constructor(code: OrderSupportTicketError["code"], message: string) {
    super(message);
    this.code = code;
    this.name = "OrderSupportTicketError";
  }
}

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  );
}

function sanitizeDetails(raw: unknown): string {
  const text = String(raw ?? "").trim();
  if (!text) {
    throw new OrderSupportTicketError(
      "INVALID_DETAILS",
      "Please describe the issue in the details field."
    );
  }
  if (text.length > ORDER_SUPPORT_DETAILS_MAX) {
    throw new OrderSupportTicketError(
      "INVALID_DETAILS",
      `Details must be ${ORDER_SUPPORT_DETAILS_MAX} characters or fewer.`
    );
  }
  return text;
}

export type OrderSupportTicketSummary = {
  id: string;
  orderId: string;
  subject: OrderSupportTicketSubject;
  subjectLabel: string;
  status: OrderSupportTicketStatus;
  statusLabel: string;
  createdAtLabel: string;
  details: string;
  planName: string | null;
  iccid: string | null;
  adminResolutionNote: string | null;
  isOpen: boolean;
  isRefundSubject: boolean;
  /** True when the submitter may post a follow-up reply. */
  canReply: boolean;
  messages: SupportTicketMessageView[];
};

function canSubmitterReply(status: OrderSupportTicketStatus): boolean {
  return (
    status === OrderSupportTicketStatus.OPEN ||
    status === OrderSupportTicketStatus.PENDING_REVIEW ||
    status === OrderSupportTicketStatus.IN_REVIEW ||
    status === OrderSupportTicketStatus.INFO_REQUIRED ||
    status === OrderSupportTicketStatus.RESOLVED
  );
}

export function toOrderSupportTicketSummary(
  row: {
    id: string;
    orderId: string;
    subject: OrderSupportTicketSubject;
    status: OrderSupportTicketStatus;
    createdAt: Date;
    details: string;
    planName: string | null;
    iccid: string | null;
    adminResolutionNote: string | null;
  },
  messages: SupportTicketMessageView[] = []
): OrderSupportTicketSummary {
  const isOpen = isOrderSupportTicketOpenStatus(row.status);
  return {
    id: row.id,
    orderId: row.orderId,
    subject: row.subject,
    subjectLabel: orderSupportSubjectLabel(row.subject),
    status: row.status,
    statusLabel: orderSupportStatusLabel(row.status),
    createdAtLabel: formatWalletDateTime(row.createdAt),
    details: row.details,
    planName: row.planName,
    iccid: row.iccid,
    adminResolutionNote: row.adminResolutionNote,
    isOpen,
    isRefundSubject: row.subject === OrderSupportTicketSubject.REFUND_REQUEST,
    canReply: canSubmitterReply(row.status),
    messages,
  };
}

async function resolveCustomerRefundAmountCents(
  orderId: string
): Promise<number | null> {
  const purchase = await prisma.walletEsimPurchase.findFirst({
    where: { orderId },
    select: { priceCents: true },
    orderBy: { createdAt: "desc" },
  });
  if (purchase && Number.isInteger(purchase.priceCents) && purchase.priceCents > 0) {
    return purchase.priceCents;
  }
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: { displayAmount: true },
  });
  if (order?.displayAmount != null) {
    const cents = Math.round(Number(order.displayAmount) * 100);
    return Number.isFinite(cents) && cents > 0 ? cents : null;
  }
  return null;
}

export async function createCustomerOrderSupportTicket(input: {
  customerUserId: string;
  orderId: string;
  subject: unknown;
  details: unknown;
}): Promise<{ ticketId: string; duplicate: boolean; summary: OrderSupportTicketSummary }> {
  if (!isOrderSupportTicketSubject(input.subject)) {
    throw new OrderSupportTicketError(
      "INVALID_SUBJECT",
      "Please select a valid subject."
    );
  }
  const subject = input.subject;
  const details = sanitizeDetails(input.details);
  const orderId = String(input.orderId ?? "").trim();
  if (!orderId) {
    throw new OrderSupportTicketError("ORDER_UNAVAILABLE", "Order not found.");
  }

  try {
    return await withPrismaRetry(async () => {
      const order = await prisma.order.findFirst({
        where: { id: orderId, userId: input.customerUserId },
        select: {
          id: true,
          planName: true,
          partnerEsimPurchase: { select: { id: true } },
        },
      });
      if (!order || order.partnerEsimPurchase) {
        throw new OrderSupportTicketError(
          "ORDER_UNAVAILABLE",
          "This order is unavailable for a support ticket."
        );
      }

      const existing = await prisma.orderSupportTicket.findFirst({
        where: {
          orderId,
          status: {
            in: [
              OrderSupportTicketStatus.OPEN,
              OrderSupportTicketStatus.PENDING_REVIEW,
              OrderSupportTicketStatus.IN_REVIEW,
              OrderSupportTicketStatus.INFO_REQUIRED,
            ],
          },
        },
      });
      if (existing) {
        const messages = await listOrderSupportTicketMessages(existing.id);
        return {
          ticketId: existing.id,
          duplicate: true,
          summary: toOrderSupportTicketSummary(existing, messages),
        };
      }

      const iccid = await resolveOrderIccidPlaintext(orderId).catch(() => null);
      const isRefund = subject === "REFUND_REQUEST";
      const refundAmountCents = isRefund
        ? await resolveCustomerRefundAmountCents(orderId)
        : null;
      const status = isRefund
        ? OrderSupportTicketStatus.PENDING_REVIEW
        : OrderSupportTicketStatus.OPEN;

      try {
        const created = await prisma.$transaction(async (tx) => {
          const ticket = await tx.orderSupportTicket.create({
            data: {
              actorType: OrderSupportTicketActor.CUSTOMER,
              subject,
              status,
              orderId,
              submittedByUserId: input.customerUserId,
              planName: order.planName,
              iccid,
              details,
              refundAmountCents,
              openOrderKey: orderId,
            },
          });
          await tx.orderSupportTicketMessage.create({
            data: {
              ticketId: ticket.id,
              senderRole: OrderSupportTicketMessageSender.CUSTOMER,
              senderUserId: input.customerUserId,
              body: details,
            },
          });
          return ticket;
        });
        await writeAuditLog({
          actorUserId: input.customerUserId,
          action: ORDER_SUPPORT_AUDIT.create,
          targetType: "OrderSupportTicket",
          targetId: created.id,
          metadata: {
            actorType: "CUSTOMER",
            subject,
            orderId,
          },
        }).catch(() => null);
        return {
          ticketId: created.id,
          duplicate: false,
          summary: toOrderSupportTicketSummary(created, [
            {
              id: "initial",
              senderRole: OrderSupportTicketMessageSender.CUSTOMER,
              body: details,
              createdAtLabel: formatWalletDateTime(created.createdAt),
              isAdmin: false,
            },
          ]),
        };
      } catch (error) {
        if (isUniqueViolation(error)) {
          const again = await prisma.orderSupportTicket.findFirst({
            where: {
              orderId,
              status: {
                in: [
                  OrderSupportTicketStatus.OPEN,
                  OrderSupportTicketStatus.PENDING_REVIEW,
                  OrderSupportTicketStatus.IN_REVIEW,
                  OrderSupportTicketStatus.INFO_REQUIRED,
                ],
              },
            },
          });
          if (again) {
            const messages = await listOrderSupportTicketMessages(again.id);
            return {
              ticketId: again.id,
              duplicate: true,
              summary: toOrderSupportTicketSummary(again, messages),
            };
          }
        }
        if (error instanceof OrderSupportTicketError) throw error;
        if (isPrismaTransientError(error)) throw error;
        throw new OrderSupportTicketError(
          "UNAVAILABLE",
          "Unable to submit the support ticket right now."
        );
      }
    });
  } catch (error) {
    if (error instanceof OrderSupportTicketError) throw error;
    throw new OrderSupportTicketError(
      "UNAVAILABLE",
      "Unable to submit the support ticket right now."
    );
  }
}

export async function createPartnerOrderSupportTicket(input: {
  partnerUserId: string;
  orderId: string;
  subject: unknown;
  details: unknown;
}): Promise<{ ticketId: string; duplicate: boolean; summary: OrderSupportTicketSummary }> {
  if (!isOrderSupportTicketSubject(input.subject)) {
    throw new OrderSupportTicketError(
      "INVALID_SUBJECT",
      "Please select a valid subject."
    );
  }
  const subject = input.subject;
  const details = sanitizeDetails(input.details);
  const orderId = String(input.orderId ?? "").trim();
  if (!orderId) {
    throw new OrderSupportTicketError("ORDER_UNAVAILABLE", "Order not found.");
  }

  const actor = await requireActivePartnerActor(input.partnerUserId);
  if (!actor) {
    throw new OrderSupportTicketError(
      "FORBIDDEN",
      "Partner access is unavailable."
    );
  }

  try {
    return await withPrismaRetry(async () => {
      const purchase = await prisma.partnerEsimPurchase.findFirst({
        where: {
          partnerId: actor.partnerId,
          orderId,
          status: PartnerEsimPurchaseStatus.COMPLETED,
        },
        select: {
          id: true,
          partnerChargeCents: true,
          planName: true,
          order: { select: { id: true, planName: true } },
        },
      });
      if (!purchase?.order) {
        throw new OrderSupportTicketError(
          "ORDER_UNAVAILABLE",
          "This Partner order is unavailable for a support ticket."
        );
      }
      const partnerOrder = purchase.order;
      const planNameSnapshot =
        purchase.planName || partnerOrder.planName;

      const existing = await prisma.orderSupportTicket.findFirst({
        where: {
          orderId,
          status: {
            in: [
              OrderSupportTicketStatus.OPEN,
              OrderSupportTicketStatus.PENDING_REVIEW,
              OrderSupportTicketStatus.IN_REVIEW,
              OrderSupportTicketStatus.INFO_REQUIRED,
            ],
          },
        },
      });
      if (existing) {
        const messages = await listOrderSupportTicketMessages(existing.id);
        return {
          ticketId: existing.id,
          duplicate: true,
          summary: toOrderSupportTicketSummary(existing, messages),
        };
      }

      const iccid = await resolveOrderIccidPlaintext(orderId).catch(() => null);
      const isRefund = subject === "REFUND_REQUEST";
      const refundAmountCents =
        isRefund && purchase.partnerChargeCents > 0
          ? purchase.partnerChargeCents
          : null;
      const status = isRefund
        ? OrderSupportTicketStatus.PENDING_REVIEW
        : OrderSupportTicketStatus.OPEN;

      try {
        const created = await prisma.$transaction(async (tx) => {
          const ticket = await tx.orderSupportTicket.create({
            data: {
              actorType: OrderSupportTicketActor.PARTNER,
              subject,
              status,
              orderId,
              submittedByUserId: input.partnerUserId,
              partnerId: actor.partnerId,
              planName: planNameSnapshot,
              iccid,
              details,
              refundAmountCents,
              openOrderKey: orderId,
            },
          });
          await tx.orderSupportTicketMessage.create({
            data: {
              ticketId: ticket.id,
              senderRole: OrderSupportTicketMessageSender.PARTNER,
              senderUserId: input.partnerUserId,
              body: details,
            },
          });
          return ticket;
        });
        await writeAuditLog({
          actorUserId: input.partnerUserId,
          action: ORDER_SUPPORT_AUDIT.create,
          targetType: "OrderSupportTicket",
          targetId: created.id,
          metadata: {
            actorType: "PARTNER",
            subject,
            orderId,
            partnerId: actor.partnerId,
          },
        }).catch(() => null);
        return {
          ticketId: created.id,
          duplicate: false,
          summary: toOrderSupportTicketSummary(created, [
            {
              id: "initial",
              senderRole: OrderSupportTicketMessageSender.PARTNER,
              body: details,
              createdAtLabel: formatWalletDateTime(created.createdAt),
              isAdmin: false,
            },
          ]),
        };
      } catch (error) {
        if (isUniqueViolation(error)) {
          const again = await prisma.orderSupportTicket.findFirst({
            where: {
              orderId,
              status: {
                in: [
                  OrderSupportTicketStatus.OPEN,
                  OrderSupportTicketStatus.PENDING_REVIEW,
                  OrderSupportTicketStatus.IN_REVIEW,
                  OrderSupportTicketStatus.INFO_REQUIRED,
                ],
              },
            },
          });
          if (again) {
            const messages = await listOrderSupportTicketMessages(again.id);
            return {
              ticketId: again.id,
              duplicate: true,
              summary: toOrderSupportTicketSummary(again, messages),
            };
          }
        }
        if (error instanceof OrderSupportTicketError) throw error;
        if (isPrismaTransientError(error)) throw error;
        throw new OrderSupportTicketError(
          "UNAVAILABLE",
          "Unable to submit the support ticket right now."
        );
      }
    });
  } catch (error) {
    if (error instanceof OrderSupportTicketError) throw error;
    throw new OrderSupportTicketError(
      "UNAVAILABLE",
      "Unable to submit the support ticket right now."
    );
  }
}

export async function getLatestOrderSupportTicketForOrder(
  orderId: string
): Promise<OrderSupportTicketSummary | null> {
  const row = await prisma.orderSupportTicket.findFirst({
    where: { orderId },
    orderBy: { createdAt: "desc" },
  });
  if (!row) return null;
  const messages = await listOrderSupportTicketMessages(row.id);
  return toOrderSupportTicketSummary(row, messages);
}

/** Latest ticket per orderId (one query). */
export async function mapLatestOrderSupportTicketsByOrderIds(
  orderIds: string[]
): Promise<Record<string, OrderSupportTicketSummary>> {
  const ids = [...new Set(orderIds.map((id) => id.trim()).filter(Boolean))];
  if (ids.length === 0) return {};
  const rows = await prisma.orderSupportTicket.findMany({
    where: { orderId: { in: ids } },
    orderBy: { createdAt: "desc" },
  });
  const out: Record<string, OrderSupportTicketSummary> = {};
  const latestIds: string[] = [];
  for (const row of rows) {
    if (out[row.orderId]) continue;
    out[row.orderId] = toOrderSupportTicketSummary(row);
    latestIds.push(row.id);
  }
  if (latestIds.length === 0) return out;

  const messageRows = await prisma.orderSupportTicketMessage.findMany({
    where: { ticketId: { in: latestIds } },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      ticketId: true,
      senderRole: true,
      body: true,
      createdAt: true,
    },
  });
  const byTicket = new Map<string, SupportTicketMessageView[]>();
  for (const row of messageRows) {
    const list = byTicket.get(row.ticketId) ?? [];
    list.push({
      id: row.id,
      senderRole: row.senderRole,
      body: row.body,
      createdAtLabel: formatWalletDateTime(row.createdAt),
      isAdmin: row.senderRole === OrderSupportTicketMessageSender.ADMIN,
    });
    byTicket.set(row.ticketId, list);
  }
  for (const summary of Object.values(out)) {
    summary.messages = byTicket.get(summary.id) ?? [];
  }
  return out;
}

/**
 * Customer/partner follow-up reply. Reopens INFO_REQUIRED / RESOLVED → OPEN.
 * Admin alert email is best-effort after commit.
 */
export async function replyToOrderSupportTicket(input: {
  userId: string;
  role: Role;
  ticketId: string;
  message: unknown;
}): Promise<OrderSupportTicketSummary> {
  let body: string;
  try {
    body = sanitizeSupportTicketMessageBody(input.message);
  } catch (error) {
    throw new OrderSupportTicketError(
      "INVALID_MESSAGE",
      error instanceof Error ? error.message : "Message cannot be empty."
    );
  }

  const ticket = await prisma.orderSupportTicket.findUnique({
    where: { id: input.ticketId },
    include: {
      submittedBy: { select: { email: true, name: true } },
    },
  });
  if (!ticket) {
    throw new OrderSupportTicketError("NOT_FOUND", "Ticket not found.");
  }
  if (ticket.submittedByUserId !== input.userId) {
    throw new OrderSupportTicketError("FORBIDDEN", "Access denied.");
  }
  if (!canSubmitterReply(ticket.status)) {
    throw new OrderSupportTicketError(
      "INVALID_STATE",
      "This ticket is closed and cannot accept replies."
    );
  }

  const expectedActor =
    input.role === Role.PARTNER
      ? OrderSupportTicketActor.PARTNER
      : OrderSupportTicketActor.CUSTOMER;
  if (ticket.actorType !== expectedActor) {
    throw new OrderSupportTicketError("FORBIDDEN", "Access denied.");
  }

  await assertUserCanAccessOrderForSupport({
    userId: input.userId,
    role: input.role,
    orderId: ticket.orderId,
  });

  const senderRole = submitterMessageSenderRole(ticket.actorType);
  const shouldReopen =
    ticket.status === OrderSupportTicketStatus.INFO_REQUIRED ||
    ticket.status === OrderSupportTicketStatus.RESOLVED;
  const nextStatus = shouldReopen
    ? OrderSupportTicketStatus.OPEN
    : ticket.status;

  try {
    const updated = await withPrismaRetry(() =>
      prisma.$transaction(async (tx) => {
        await tx.orderSupportTicketMessage.create({
          data: {
            ticketId: ticket.id,
            senderRole,
            senderUserId: input.userId,
            body,
          },
        });
        return tx.orderSupportTicket.update({
          where: { id: ticket.id },
          data: {
            status: nextStatus,
            openOrderKey:
              nextStatus === OrderSupportTicketStatus.OPEN ||
              nextStatus === OrderSupportTicketStatus.PENDING_REVIEW ||
              nextStatus === OrderSupportTicketStatus.IN_REVIEW ||
              nextStatus === OrderSupportTicketStatus.INFO_REQUIRED
                ? ticket.openOrderKey ?? ticket.orderId
                : ticket.openOrderKey,
          },
        });
      })
    );

    await writeAuditLog({
      actorUserId: input.userId,
      action: ORDER_SUPPORT_AUDIT.submitterReply,
      targetType: "OrderSupportTicket",
      targetId: ticket.id,
      metadata: {
        orderId: ticket.orderId,
        previousStatus: ticket.status,
        nextStatus,
      },
    }).catch(() => null);

    try {
      await sendSupportTicketSubmitterReplyAdminAlert({
        ticket: {
          id: updated.id,
          orderId: updated.orderId,
          actorType: updated.actorType,
          subjectLabel: orderSupportSubjectLabel(updated.subject),
          status: updated.status,
          submitterEmail: ticket.submittedBy.email,
          submitterName: ticket.submittedBy.name,
        },
        replyBody: body,
        senderLabel:
          ticket.actorType === "PARTNER"
            ? ticket.submittedBy.name || ticket.submittedBy.email || "Partner"
            : ticket.submittedBy.name ||
              ticket.submittedBy.email ||
              "Customer",
      });
    } catch (error) {
      console.error("support_ticket_submitter_reply_alert_wrap_failed", {
        ticketId: ticket.id,
        name: error instanceof Error ? error.name : typeof error,
      });
    }

    const messages = await listOrderSupportTicketMessages(updated.id);
    return toOrderSupportTicketSummary(updated, messages);
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new OrderSupportTicketError(
        "ALREADY_OPEN",
        "Another open ticket already exists for this order."
      );
    }
    if (error instanceof OrderSupportTicketError) throw error;
    throw new OrderSupportTicketError(
      "UNAVAILABLE",
      "Unable to post your reply right now."
    );
  }
}

export async function assertUserCanAccessOrderForSupport(options: {
  userId: string;
  role: Role;
  orderId: string;
}): Promise<{
  orderId: string;
  planName: string | null;
  iccid: string | null;
  actor: "CUSTOMER" | "PARTNER";
}> {
  if (options.role === Role.PARTNER) {
    const actor = await requireActivePartnerActor(options.userId);
    if (!actor) {
      throw new OrderSupportTicketError("FORBIDDEN", "Partner access denied.");
    }
    const purchase = await prisma.partnerEsimPurchase.findFirst({
      where: { partnerId: actor.partnerId, orderId: options.orderId },
      select: {
        planName: true,
        order: { select: { id: true, planName: true } },
      },
    });
    if (!purchase?.order) {
      throw new OrderSupportTicketError("ORDER_UNAVAILABLE", "Order not found.");
    }
    const iccid = await resolveOrderIccidPlaintext(options.orderId).catch(
      () => null
    );
    return {
      orderId: options.orderId,
      planName: purchase.planName || purchase.order.planName,
      iccid,
      actor: "PARTNER",
    };
  }

  if (options.role === Role.CUSTOMER) {
    const order = await prisma.order.findFirst({
      where: { id: options.orderId, userId: options.userId },
      select: {
        id: true,
        planName: true,
        partnerEsimPurchase: { select: { id: true } },
      },
    });
    if (!order || order.partnerEsimPurchase) {
      throw new OrderSupportTicketError("ORDER_UNAVAILABLE", "Order not found.");
    }
    const iccid = await resolveOrderIccidPlaintext(options.orderId).catch(
      () => null
    );
    return {
      orderId: order.id,
      planName: order.planName,
      iccid,
      actor: "CUSTOMER",
    };
  }

  throw new OrderSupportTicketError("FORBIDDEN", "Access denied.");
}
