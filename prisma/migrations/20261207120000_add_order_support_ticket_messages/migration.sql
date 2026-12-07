-- Two-way support ticket message thread
CREATE TYPE "OrderSupportTicketMessageSender" AS ENUM ('CUSTOMER', 'PARTNER', 'ADMIN');

CREATE TABLE "OrderSupportTicketMessage" (
    "id" TEXT NOT NULL,
    "ticketId" TEXT NOT NULL,
    "senderRole" "OrderSupportTicketMessageSender" NOT NULL,
    "senderUserId" TEXT,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "OrderSupportTicketMessage_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "OrderSupportTicketMessage_ticketId_createdAt_idx" ON "OrderSupportTicketMessage"("ticketId", "createdAt");
CREATE INDEX "OrderSupportTicketMessage_senderRole_idx" ON "OrderSupportTicketMessage"("senderRole");

ALTER TABLE "OrderSupportTicketMessage" ADD CONSTRAINT "OrderSupportTicketMessage_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "OrderSupportTicket"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill initial submitter message from existing ticket.details
INSERT INTO "OrderSupportTicketMessage" ("id", "ticketId", "senderRole", "senderUserId", "body", "createdAt")
SELECT
  gen_random_uuid()::text,
  t."id",
  CASE WHEN t."actorType"::text = 'PARTNER' THEN 'PARTNER'::"OrderSupportTicketMessageSender" ELSE 'CUSTOMER'::"OrderSupportTicketMessageSender" END,
  t."submittedByUserId",
  t."details",
  t."createdAt"
FROM "OrderSupportTicket" t
WHERE length(trim(t."details")) > 0;
