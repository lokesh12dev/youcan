-- CreateEnum
CREATE TYPE "PayrollRunStatus" AS ENUM ('DRAFT', 'POSTED');

-- CreateTable
CREATE TABLE "PayrollRun" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "monthStart" DATE NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "status" "PayrollRunStatus" NOT NULL DEFAULT 'DRAFT',
    "currency" TEXT NOT NULL,
    "grossMinor" BIGINT NOT NULL,
    "withholdingMinor" BIGINT NOT NULL,
    "netMinor" BIGINT NOT NULL,
    "draftHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "preparedById" TEXT NOT NULL,
    "approvedById" TEXT,
    "postedAt" TIMESTAMP(3),
    "journalId" TEXT,

    CONSTRAINT "PayrollRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PayrollLine" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "employeeCode" TEXT NOT NULL,
    "employeeName" TEXT NOT NULL,
    "grossMinor" BIGINT NOT NULL,
    "withholdingMinor" BIGINT NOT NULL,
    "netMinor" BIGINT NOT NULL,

    CONSTRAINT "PayrollLine_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PayrollRun_journalId_key" ON "PayrollRun"("journalId");

-- CreateIndex
CREATE INDEX "PayrollRun_organizationId_branchId_monthStart_idx" ON "PayrollRun"("organizationId", "branchId", "monthStart");

-- CreateIndex
CREATE UNIQUE INDEX "PayrollRun_branchId_monthStart_key" ON "PayrollRun"("branchId", "monthStart");

-- CreateIndex
CREATE UNIQUE INDEX "PayrollLine_runId_employeeId_key" ON "PayrollLine"("runId", "employeeId");

-- AddForeignKey
ALTER TABLE "PayrollRun" ADD CONSTRAINT "PayrollRun_organizationId_branchId_fkey" FOREIGN KEY ("organizationId", "branchId") REFERENCES "Branch"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollRun" ADD CONSTRAINT "PayrollRun_preparedById_fkey" FOREIGN KEY ("preparedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollRun" ADD CONSTRAINT "PayrollRun_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollRun" ADD CONSTRAINT "PayrollRun_journalId_fkey" FOREIGN KEY ("journalId") REFERENCES "JournalEntry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollLine" ADD CONSTRAINT "PayrollLine_runId_fkey" FOREIGN KEY ("runId") REFERENCES "PayrollRun"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollLine" ADD CONSTRAINT "PayrollLine_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "PayrollRun" ADD CONSTRAINT "PayrollRun_valid_totals" CHECK (
  "grossMinor" > 0 AND "withholdingMinor" >= 0 AND "netMinor" >= 0 AND "grossMinor" = "withholdingMinor" + "netMinor"
);
ALTER TABLE "PayrollRun" ADD CONSTRAINT "PayrollRun_posting_consistency" CHECK (
  ("status" = 'POSTED' AND "approvedById" IS NOT NULL AND "postedAt" IS NOT NULL AND "journalId" IS NOT NULL)
  OR ("status" = 'DRAFT' AND "approvedById" IS NULL AND "postedAt" IS NULL AND "journalId" IS NULL)
);
ALTER TABLE "PayrollLine" ADD CONSTRAINT "PayrollLine_valid_amounts" CHECK (
  "grossMinor" > 0 AND "withholdingMinor" >= 0 AND "netMinor" >= 0 AND "grossMinor" = "withholdingMinor" + "netMinor"
);

CREATE FUNCTION reject_posted_payroll_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status = 'POSTED' THEN RAISE EXCEPTION 'Posted payroll is immutable'; END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER payroll_run_posted_is_immutable BEFORE UPDATE OR DELETE ON "PayrollRun"
FOR EACH ROW EXECUTE FUNCTION reject_posted_payroll_mutation();

CREATE FUNCTION reject_posted_payroll_line_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'INSERT' AND EXISTS (SELECT 1 FROM "PayrollRun" WHERE id = OLD."runId" AND "status" = 'POSTED') THEN
    RAISE EXCEPTION 'Posted payroll lines are immutable';
  END IF;
  IF TG_OP <> 'DELETE' AND EXISTS (SELECT 1 FROM "PayrollRun" WHERE id = NEW."runId" AND "status" = 'POSTED') THEN
    RAISE EXCEPTION 'Posted payroll lines are immutable';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER payroll_line_posted_is_immutable BEFORE INSERT OR UPDATE OR DELETE ON "PayrollLine"
FOR EACH ROW EXECUTE FUNCTION reject_posted_payroll_line_mutation();
