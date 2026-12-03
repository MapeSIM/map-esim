-- Admin revenue accounting: operating expenses + accountant notes (USD cents).
-- Reversible:
--   DROP TABLE "AccountantNote";
--   DROP TABLE "BusinessExpense";
--   DROP TYPE "BusinessExpenseCategory";

CREATE TYPE "BusinessExpenseCategory" AS ENUM (
  'VPS_HOSTING',
  'MARKETING',
  'DOMAIN',
  'PAYMENT_GATEWAY',
  'OTHER'
);

CREATE TABLE "BusinessExpense" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "category" "BusinessExpenseCategory" NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "incurredOn" TIMESTAMP(3) NOT NULL,
    "notes" TEXT,
    "createdByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BusinessExpense_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AccountantNote" (
    "id" TEXT NOT NULL,
    "noteDate" TIMESTAMP(3) NOT NULL,
    "body" TEXT NOT NULL,
    "createdByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AccountantNote_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "BusinessExpense_incurredOn_idx" ON "BusinessExpense"("incurredOn");
CREATE INDEX "BusinessExpense_category_idx" ON "BusinessExpense"("category");
CREATE INDEX "BusinessExpense_createdAt_idx" ON "BusinessExpense"("createdAt");
CREATE INDEX "BusinessExpense_createdByUserId_idx" ON "BusinessExpense"("createdByUserId");

CREATE INDEX "AccountantNote_noteDate_idx" ON "AccountantNote"("noteDate");
CREATE INDEX "AccountantNote_createdAt_idx" ON "AccountantNote"("createdAt");
CREATE INDEX "AccountantNote_createdByUserId_idx" ON "AccountantNote"("createdByUserId");

ALTER TABLE "BusinessExpense"
  ADD CONSTRAINT "BusinessExpense_createdByUserId_fkey"
  FOREIGN KEY ("createdByUserId") REFERENCES "User"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "AccountantNote"
  ADD CONSTRAINT "AccountantNote_createdByUserId_fkey"
  FOREIGN KEY ("createdByUserId") REFERENCES "User"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
