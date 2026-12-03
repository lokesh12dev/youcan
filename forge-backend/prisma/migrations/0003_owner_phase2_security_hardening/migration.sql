-- ============================================================================
-- FORGE FITNESS Owner Phase 2 Pre-Flight Security & Immutability Hardening
-- Fixes all 11 raw-SQL tamper paths verified during Phase 3 Pre-Flight:
--   1. Moving a POSTED JournalLine out to a DRAFT entry (OLD vs NEW check)
--   2. Cross-entity Organization / FiscalYear / CostCenter links on POSTED JEs
--   3. Immutable & strictly validated JournalReversal audit chains
-- ============================================================================

CREATE OR REPLACE FUNCTION fn_guard_posted_journal_line()
RETURNS TRIGGER AS $$
DECLARE
  v_old_status "JournalStatus";
  v_new_status "JournalStatus";
BEGIN
  IF TG_OP = 'UPDATE' OR TG_OP = 'DELETE' THEN
    SELECT status INTO v_old_status FROM "JournalEntry" WHERE id = OLD."journalEntryId";
    IF v_old_status = 'POSTED' THEN
      RAISE EXCEPTION 'JournalLine (%) belongs to immutable POSTED JournalEntry (%) and cannot be moved, modified, or deleted.', OLD.id, OLD."journalEntryId";
    END IF;
  END IF;

  IF TG_OP = 'INSERT' OR TG_OP = 'UPDATE' THEN
    SELECT status INTO v_new_status FROM "JournalEntry" WHERE id = NEW."journalEntryId";
    IF v_new_status = 'POSTED' THEN
      RAISE EXCEPTION 'JournalLine (%) cannot be inserted or attached to already-POSTED JournalEntry (%).', NEW.id, NEW."journalEntryId";
    END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION fn_verify_posted_journal_commit()
RETURNS TRIGGER AS $$
DECLARE
  v_line_count INTEGER;
  v_sum_debit BIGINT;
  v_sum_credit BIGINT;
  v_entity_org_id TEXT;
  v_invalid_account_count INTEGER;
  v_disallowed_manual_count INTEGER;
  v_invalid_branch_count INTEGER;
  v_invalid_cc_count INTEGER;
  v_period_status "FiscalPeriodStatus";
  v_period_entity TEXT;
  v_period_fy TEXT;
  v_period_start DATE;
  v_period_end DATE;
  v_fy_entity TEXT;
BEGIN
  IF NEW.status <> 'POSTED' THEN
    RETURN NULL;
  END IF;

  SELECT "organizationId" INTO v_entity_org_id
  FROM "LegalEntity"
  WHERE id = NEW."legalEntityId";

  IF v_entity_org_id IS NULL OR v_entity_org_id <> NEW."organizationId" THEN
    RAISE EXCEPTION 'Posted JournalEntry (%) references cross-organization LegalEntity (%).', NEW.id, NEW."legalEntityId";
  END IF;

  IF NEW."branchId" IS NOT NULL THEN
    PERFORM 1 FROM "Branch" WHERE id = NEW."branchId" AND "legalEntityId" = NEW."legalEntityId";
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Posted JournalEntry (%) header branchId (%) does not belong to LegalEntity (%).', NEW.id, NEW."branchId", NEW."legalEntityId";
    END IF;
  END IF;

  SELECT COUNT(*)::int, COALESCE(SUM("debitPaise"), 0)::bigint, COALESCE(SUM("creditPaise"), 0)::bigint
  INTO v_line_count, v_sum_debit, v_sum_credit
  FROM "JournalLine"
  WHERE "journalEntryId" = NEW.id;

  IF v_line_count < 2 THEN
    RAISE EXCEPTION 'Posted JournalEntry (%) must have at least 2 lines (found %).', NEW.id, v_line_count;
  END IF;

  IF v_sum_debit <= 0 OR v_sum_debit <> v_sum_credit THEN
    RAISE EXCEPTION 'Posted JournalEntry (%) is unbalanced at commit: debit=%, credit=%.', NEW.id, v_sum_debit, v_sum_credit;
  END IF;

  IF NEW."totalDebitPaise" <> v_sum_debit OR NEW."totalCreditPaise" <> v_sum_credit THEN
    RAISE EXCEPTION 'Posted JournalEntry (%) header totals (% / %) do not match line sums (% / %).', NEW.id, NEW."totalDebitPaise", NEW."totalCreditPaise", v_sum_debit, v_sum_credit;
  END IF;

  SELECT COUNT(*)::int INTO v_invalid_account_count
  FROM "JournalLine" jl
  JOIN "Account" a ON a.id = jl."accountId"
  WHERE jl."journalEntryId" = NEW.id
    AND (a."legalEntityId" <> NEW."legalEntityId" OR a."isActive" = false OR a."isGroup" = true);

  IF v_invalid_account_count > 0 THEN
    RAISE EXCEPTION 'Posted JournalEntry (%) references inactive, group, or cross-entity accounts.', NEW.id;
  END IF;

  IF NEW."sourceType" = 'MANUAL' THEN
    SELECT COUNT(*)::int INTO v_disallowed_manual_count
    FROM "JournalLine" jl
    JOIN "Account" a ON a.id = jl."accountId"
    WHERE jl."journalEntryId" = NEW.id
      AND a."allowManualPosting" = false;

    IF v_disallowed_manual_count > 0 THEN
      RAISE EXCEPTION 'Posted manual JournalEntry (%) targets an account that disallows manual posting.', NEW.id;
    END IF;
  END IF;

  SELECT COUNT(*)::int INTO v_invalid_branch_count
  FROM "JournalLine" jl
  JOIN "Branch" b ON b.id = jl."branchId"
  WHERE jl."journalEntryId" = NEW.id
    AND jl."branchId" IS NOT NULL
    AND b."legalEntityId" <> NEW."legalEntityId";

  IF v_invalid_branch_count > 0 THEN
    RAISE EXCEPTION 'Posted JournalEntry (%) references a branch belonging to a different LegalEntity.', NEW.id;
  END IF;

  SELECT COUNT(*)::int INTO v_invalid_cc_count
  FROM "JournalLine" jl
  JOIN "CostCenter" cc ON cc.id = jl."costCenterId"
  WHERE jl."journalEntryId" = NEW.id
    AND jl."costCenterId" IS NOT NULL
    AND cc."legalEntityId" <> NEW."legalEntityId";

  IF v_invalid_cc_count > 0 THEN
    RAISE EXCEPTION 'Posted JournalEntry (%) references a CostCenter belonging to a different LegalEntity.', NEW.id;
  END IF;

  SELECT "legalEntityId" INTO v_fy_entity
  FROM "FiscalYear"
  WHERE id = NEW."fiscalYearId";

  IF v_fy_entity IS NULL OR v_fy_entity <> NEW."legalEntityId" THEN
    RAISE EXCEPTION 'Posted JournalEntry (%) references invalid or cross-entity FiscalYear (%).', NEW.id, NEW."fiscalYearId";
  END IF;

  SELECT status, "legalEntityId", "fiscalYearId", "startDate", "endDate"
  INTO v_period_status, v_period_entity, v_period_fy, v_period_start, v_period_end
  FROM "FiscalPeriod"
  WHERE id = NEW."fiscalPeriodId";

  IF v_period_status IS NULL OR v_period_entity <> NEW."legalEntityId" OR v_period_fy <> NEW."fiscalYearId" THEN
    RAISE EXCEPTION 'Posted JournalEntry (%) references invalid or mismatched FiscalPeriod (%).', NEW.id, NEW."fiscalPeriodId";
  END IF;

  IF v_period_status = 'LOCKED' THEN
    RAISE EXCEPTION 'Cannot post JournalEntry (%) into LOCKED FiscalPeriod (%).', NEW.id, NEW."fiscalPeriodId";
  END IF;

  IF NEW."postingDate" < v_period_start OR NEW."postingDate" > v_period_end THEN
    RAISE EXCEPTION 'JournalEntry (%) postingDate (%) falls outside FiscalPeriod (%) [% .. %].', NEW.id, NEW."postingDate", NEW."fiscalPeriodId", v_period_start, v_period_end;
  END IF;

  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

-- Guard JournalReversal against unauthorized, cross-entity, draft, self-referencing, or mutable records
CREATE OR REPLACE FUNCTION fn_guard_journal_reversal()
RETURNS TRIGGER AS $$
DECLARE
  v_orig_status "JournalStatus";
  v_orig_org TEXT;
  v_orig_entity TEXT;
  v_orig_type "JournalEntryType";
  v_rev_status "JournalStatus";
  v_rev_org TEXT;
  v_rev_entity TEXT;
  v_rev_type "JournalEntryType";
BEGIN
  IF TG_OP = 'UPDATE' OR TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'JournalReversal (%) is immutable historical audit evidence.', OLD.id;
  END IF;

  IF NEW."originalJournalId" = NEW."reversalJournalId" THEN
    RAISE EXCEPTION 'JournalReversal cannot reference itself (%).', NEW."originalJournalId";
  END IF;

  SELECT status, "organizationId", "legalEntityId", "entryType"
  INTO v_orig_status, v_orig_org, v_orig_entity, v_orig_type
  FROM "JournalEntry"
  WHERE id = NEW."originalJournalId";

  SELECT status, "organizationId", "legalEntityId", "entryType"
  INTO v_rev_status, v_rev_org, v_rev_entity, v_rev_type
  FROM "JournalEntry"
  WHERE id = NEW."reversalJournalId";

  IF v_orig_status IS NULL OR v_rev_status IS NULL THEN
    RAISE EXCEPTION 'JournalReversal references nonexistent journal entry.';
  END IF;

  IF v_orig_status <> 'POSTED' OR v_rev_status <> 'POSTED' THEN
    RAISE EXCEPTION 'JournalReversal requires both original (%) and reversal (%) entries to be POSTED.', v_orig_status, v_rev_status;
  END IF;

  IF v_orig_type = 'REVERSAL' OR v_rev_type <> 'REVERSAL' THEN
    RAISE EXCEPTION 'JournalReversal invalid entryType pairing (% -> %).', v_orig_type, v_rev_type;
  END IF;

  IF v_orig_org <> NEW."organizationId" OR v_rev_org <> NEW."organizationId"
     OR v_orig_entity <> NEW."legalEntityId" OR v_rev_entity <> NEW."legalEntityId" THEN
    RAISE EXCEPTION 'JournalReversal cross-organization or cross-entity reference rejected.';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_guard_journal_reversal ON "JournalReversal";
CREATE TRIGGER trg_guard_journal_reversal
  BEFORE INSERT OR UPDATE OR DELETE ON "JournalReversal"
  FOR EACH ROW
  EXECUTE FUNCTION fn_guard_journal_reversal();
