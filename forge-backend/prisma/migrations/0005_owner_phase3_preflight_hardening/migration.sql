-- Pre-Flight 4.2 & 4.4: Budget Edit/Archive/Branch columns + DB-level Invoice & InvoiceLine immutability triggers

CREATE TYPE "BudgetStatus" AS ENUM ('ACTIVE', 'ARCHIVED');

ALTER TABLE "Budget"
  ADD COLUMN "branchId" TEXT,
  ADD COLUMN "status" "BudgetStatus" NOT NULL DEFAULT 'ACTIVE',
  ADD COLUMN "archivedAt" TIMESTAMP(3),
  ADD COLUMN "archivedByUserId" TEXT;

ALTER TABLE "Budget"
  ADD CONSTRAINT "Budget_branchId_fkey"
  FOREIGN KEY ("branchId") REFERENCES "Branch"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "Budget_legalEntityId_status_startDate_endDate_idx"
  ON "Budget"("legalEntityId", "status", "startDate", "endDate");

-- ---------------------------------------------------------------------------
-- Invoice & InvoiceLine Database-Level Immutability Guards (Pre-Flight 4.2)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION fn_guard_posted_invoice()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status IN ('POSTED', 'CANCELLED') THEN
      RAISE EXCEPTION 'Cannot delete % Invoice (id=%). Issue a Credit Note or cancellation.', OLD.status, OLD.id;
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.status IN ('POSTED', 'CANCELLED') THEN
    -- Immutable identity, dates, totals, and posting linkage once POSTED/CANCELLED
    IF NEW."organizationId" IS DISTINCT FROM OLD."organizationId"
       OR NEW."legalEntityId" IS DISTINCT FROM OLD."legalEntityId"
       OR NEW."branchId" IS DISTINCT FROM OLD."branchId"
       OR NEW."customerId" IS DISTINCT FROM OLD."customerId"
       OR NEW."membershipContractId" IS DISTINCT FROM OLD."membershipContractId"
       OR NEW."invoiceType" IS DISTINCT FROM OLD."invoiceType"
       OR NEW."draftNumber" IS DISTINCT FROM OLD."draftNumber"
       OR NEW."invoiceNumber" IS DISTINCT FROM OLD."invoiceNumber"
       OR NEW."issueDate" IS DISTINCT FROM OLD."issueDate"
       OR NEW."dueDate" IS DISTINCT FROM OLD."dueDate"
       OR NEW."currency" IS DISTINCT FROM OLD."currency"
       OR NEW."subtotalPaise" IS DISTINCT FROM OLD."subtotalPaise"
       OR NEW."discountPaise" IS DISTINCT FROM OLD."discountPaise"
       OR NEW."taxTotalPaise" IS DISTINCT FROM OLD."taxTotalPaise"
       OR NEW."grandTotalPaise" IS DISTINCT FROM OLD."grandTotalPaise"
       OR NEW."journalEntryId" IS DISTINCT FROM OLD."journalEntryId"
       OR NEW."createdByUserId" IS DISTINCT FROM OLD."createdByUserId"
       OR NEW."postedByUserId" IS DISTINCT FROM OLD."postedByUserId"
       OR NEW."postedAt" IS DISTINCT FROM OLD."postedAt" THEN
      RAISE EXCEPTION 'Cannot mutate immutable commercial/financial columns of % Invoice (id=%).', OLD.status, OLD.id;
    END IF;

    IF OLD.status = 'CANCELLED' THEN
      IF NEW.status IS DISTINCT FROM OLD.status
         OR NEW."paidPaise" IS DISTINCT FROM OLD."paidPaise"
         OR NEW."creditedPaise" IS DISTINCT FROM OLD."creditedPaise"
         OR NEW."outstandingPaise" IS DISTINCT FROM OLD."outstandingPaise"
         OR NEW."paymentStatus" IS DISTINCT FROM OLD."paymentStatus"
         OR NEW."reversalJournalId" IS DISTINCT FROM OLD."reversalJournalId"
         OR NEW."cancelledAt" IS DISTINCT FROM OLD."cancelledAt" THEN
        RAISE EXCEPTION 'CANCELLED Invoice (id=%) is immutable.', OLD.id;
      END IF;
    ELSIF OLD.status = 'POSTED' THEN
      IF NEW.status = 'DRAFT' THEN
        RAISE EXCEPTION 'Cannot downgrade POSTED Invoice (id=%) back to DRAFT.', OLD.id;
      ELSIF NEW.status = 'CANCELLED' THEN
        IF NEW."reversalJournalId" IS NULL OR NEW."cancelledAt" IS NULL THEN
          RAISE EXCEPTION 'Cancelling POSTED Invoice (id=%) requires reversalJournalId and cancelledAt.', OLD.id;
        END IF;
      ELSIF NEW.status = 'POSTED' THEN
        IF NEW."paidPaise" < 0
           OR NEW."creditedPaise" < 0
           OR NEW."outstandingPaise" < 0
           OR (NEW."paidPaise" + NEW."creditedPaise" + NEW."outstandingPaise") <> OLD."grandTotalPaise" THEN
          RAISE EXCEPTION 'Settlement equation mismatch on POSTED Invoice (id=%): paid + credited + outstanding must equal grandTotalPaise.', OLD.id;
        END IF;
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_posted_invoice ON "Invoice";
CREATE TRIGGER trg_guard_posted_invoice
  BEFORE UPDATE OR DELETE ON "Invoice"
  FOR EACH ROW
  EXECUTE FUNCTION fn_guard_posted_invoice();

CREATE OR REPLACE FUNCTION fn_guard_posted_invoice_line()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_invoice_id TEXT;
  v_status TEXT;
BEGIN
  v_invoice_id := CASE WHEN TG_OP = 'INSERT' THEN NEW."invoiceId" ELSE OLD."invoiceId" END;
  SELECT status::text INTO v_status FROM "Invoice" WHERE id = v_invoice_id;
  IF v_status IN ('POSTED', 'CANCELLED') THEN
    RAISE EXCEPTION 'Cannot % lines of % Invoice (id=%). Issue a Credit Note instead.', TG_OP, v_status, v_invoice_id;
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_posted_invoice_line ON "InvoiceLine";
CREATE TRIGGER trg_guard_posted_invoice_line
  BEFORE INSERT OR UPDATE OR DELETE ON "InvoiceLine"
  FOR EACH ROW
  EXECUTE FUNCTION fn_guard_posted_invoice_line();
