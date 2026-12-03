import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { OwnerResolvedContext } from '../rbac/owner-rbac.decorator';
import { formatDateIso, parseIsoDateStrict, toMoney } from '../accounting/accounting.types';

export { formatDateIso, parseIsoDateStrict, toMoney };

/**
 * Allocates strictly sequential, non-reusable operational document numbers
 * (INV-, RCP-, CN-, REF-, EXP-, TRF-, LN-, CUST-) using PostgreSQL atomic upsert.
 */
export async function allocateOperationalNumberTx(
  tx: Prisma.TransactionClient,
  organizationId: string,
  legalEntityId: string,
  seqKey: string,
  prefix: string,
  padding = 6,
): Promise<string> {
  const rows = await tx.$queryRaw<Array<{ lastNumber: number; padding: number }>>`
    INSERT INTO "OperationalSequence" (
      id, "organizationId", "legalEntityId", "seqKey", prefix, "lastNumber", padding, "updatedAt"
    )
    VALUES (
      'seq-' || md5(${legalEntityId} || ':' || ${seqKey} || ':' || clock_timestamp()::text || ':' || random()::text),
      ${organizationId},
      ${legalEntityId},
      ${seqKey},
      ${prefix},
      1,
      ${padding},
      NOW()
    )
    ON CONFLICT ("legalEntityId", "seqKey")
    DO UPDATE SET "lastNumber" = "OperationalSequence"."lastNumber" + 1, "updatedAt" = NOW()
    RETURNING "lastNumber", padding
  `;
  const row = rows[0];
  return `${prefix}-${String(row.lastNumber).padStart(row.padding, '0')}`;
}

export async function assertBranchInEntityTx(
  tx: Prisma.TransactionClient,
  organizationId: string,
  legalEntityId: string,
  branchId: string,
) {
  const branch = await tx.branch.findFirst({
    where: { id: branchId, organizationId, legalEntityId },
  });
  if (!branch) {
    throw new BadRequestException(
      'Branch does not exist inside the specified organization and legal entity.',
    );
  }
  return branch;
}

export function resolveEffectiveBranchFilter(
  ctx: OwnerResolvedContext,
  requestedBranchId?: string,
  allowEntityConsolidated = true,
): string | undefined {
  const trimmed = requestedBranchId?.trim() || undefined;
  if (ctx.hasAllBranchAccess) {
    return trimmed;
  }
  if (!trimmed) {
    if (!allowEntityConsolidated || ctx.allowedBranchIds.length !== 1) {
      throw new ForbiddenException(
        'Branch-scoped role cannot query consolidated entity totals without an authorized branchId.',
      );
    }
    return ctx.allowedBranchIds[0];
  }
  if (!ctx.allowedBranchIds.includes(trimmed)) {
    throw new ForbiddenException('You do not hold branch permission for the requested branch.');
  }
  return trimmed;
}

export function normalizePhoneDigits(phone?: string | null): string | null {
  if (!phone) return null;
  const digits = phone.replace(/[^\d]/g, '');
  if (!digits) return null;
  return digits.length > 10 ? digits.slice(-10) : digits;
}

export function escapeCsvCell(raw: string | number | null | undefined): string {
  const str = raw === null || raw === undefined ? '' : String(raw);
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function addDaysUtc(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 86400000);
}

export function addMonthsMinusOneDayUtc(date: Date, months: number): Date {
  const d = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, date.getUTCDate()),
  );
  return addDaysUtc(d, -1);
}

export function diffCalendarDaysUtc(startDate: Date, endDate: Date): number {
  const s = Date.UTC(
    startDate.getUTCFullYear(),
    startDate.getUTCMonth(),
    startDate.getUTCDate(),
  );
  const e = Date.UTC(
    endDate.getUTCFullYear(),
    endDate.getUTCMonth(),
    endDate.getUTCDate(),
  );
  return Math.round((e - s) / 86400000);
}
