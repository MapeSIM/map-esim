/**
 * Support ticket conversation thread helpers.
 */
import "server-only";

import {
  OrderSupportTicketMessageSender,
  OrderSupportTicketStatus,
  type OrderSupportTicketActor,
} from "@prisma/client";
import { prisma, withPrismaRetry } from "@/app/lib/db";
import { ORDER_SUPPORT_DETAILS_MAX } from "@/app/lib/support/orderSupportTicketConstants";
import { formatWalletDateTime } from "@/app/lib/wallet/display";

export type SupportTicketMessageView = {
  id: string;
  senderRole: OrderSupportTicketMessageSender;
  body: string;
  createdAtLabel: string;
  isAdmin: boolean;
};

export function sanitizeSupportTicketMessageBody(raw: unknown): string {
  const text = String(raw ?? "")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .trim();
  if (!text) {
    throw new Error("Message cannot be empty.");
  }
  if (text.length > ORDER_SUPPORT_DETAILS_MAX) {
    throw new Error(
      `Message must be ${ORDER_SUPPORT_DETAILS_MAX} characters or fewer.`
    );
  }
  return text;
}

export function submitterMessageSenderRole(
  actorType: OrderSupportTicketActor
): OrderSupportTicketMessageSender {
  return actorType === "PARTNER"
    ? OrderSupportTicketMessageSender.PARTNER
    : OrderSupportTicketMessageSender.CUSTOMER;
}

export async function listOrderSupportTicketMessages(
  ticketId: string
): Promise<SupportTicketMessageView[]> {
  const rows = await prisma.orderSupportTicketMessage.findMany({
    where: { ticketId },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      senderRole: true,
      body: true,
      createdAt: true,
    },
  });
  return rows.map((row) => ({
    id: row.id,
    senderRole: row.senderRole,
    body: row.body,
    createdAtLabel: formatWalletDateTime(row.createdAt),
    isAdmin: row.senderRole === OrderSupportTicketMessageSender.ADMIN,
  }));
}

export async function appendOrderSupportTicketMessage(input: {
  ticketId: string;
  senderRole: OrderSupportTicketMessageSender;
  senderUserId: string | null;
  body: string;
}) {
  return withPrismaRetry(() =>
    prisma.orderSupportTicketMessage.create({
      data: {
        ticketId: input.ticketId,
        senderRole: input.senderRole,
        senderUserId: input.senderUserId,
        body: input.body,
      },
    })
  );
}

/** Statuses the unified admin reply form may set (non-refund path). */
export type AdminReplyTargetStatus =
  | "OPEN"
  | "INFO_REQUIRED"
  | "RESOLVED";

export function parseAdminReplyTargetStatus(
  raw: unknown
): AdminReplyTargetStatus | null {
  const value = String(raw ?? "").trim().toUpperCase();
  if (value === "AWAITING_CUSTOMER" || value === "NEEDS_INFO") {
    return "INFO_REQUIRED";
  }
  if (value === "OPEN" || value === "INFO_REQUIRED" || value === "RESOLVED") {
    return value;
  }
  return null;
}

export function isSubmitterReopenableStatus(
  status: OrderSupportTicketStatus
): boolean {
  return (
    status === OrderSupportTicketStatus.INFO_REQUIRED ||
    status === OrderSupportTicketStatus.RESOLVED ||
    status === OrderSupportTicketStatus.REJECTED
  );
}
