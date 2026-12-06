-- Retail Google review ask idempotency (partner/white-label orders never use this).
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "reviewEmailSentAt" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "Order_reviewEmailSentAt_idx" ON "Order"("reviewEmailSentAt");
CREATE INDEX IF NOT EXISTS "Order_createdAt_reviewEmailSentAt_idx" ON "Order"("createdAt", "reviewEmailSentAt");
