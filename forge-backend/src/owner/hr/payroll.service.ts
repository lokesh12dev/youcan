import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';
import PDFDocument = require('pdfkit');
import { MoneyHelper } from '../../common/money/money.helper';
import { PrismaService } from '../../prisma/prisma.service';
import { AccountingPostingService, InternalAccountingLineInput } from '../accounting/accounting-posting.service';
import { parseIsoDateStrict } from '../accounting/accounting.types';
import { OwnerAuditService } from '../audit/owner-audit.service';
import { branchLocalDate } from './branch-local-date';
import { PreparePayrollDto } from './payroll.dto';

type PayrollScope = { organizationId: string; branchId: string };
const runDetails = { lines: { orderBy: { employeeCode: 'asc' as const } } } satisfies Prisma.PayrollRunInclude;
type Run = Prisma.PayrollRunGetPayload<{ include: typeof runDetails }>;

function serializeRun({ draftHash: _hash, grossMinor, withholdingMinor, netMinor, lines, ...run }: Run) {
  return {
    ...run, month: run.monthStart.toISOString().slice(0, 7),
    grossMinor: grossMinor.toString(), withholdingMinor: withholdingMinor.toString(), netMinor: netMinor.toString(),
    lines: lines.map((line) => ({
      ...line, grossMinor: line.grossMinor.toString(),
      withholdingMinor: line.withholdingMinor.toString(), netMinor: line.netMinor.toString(),
    })),
  };
}

function endOfMonth(monthStart: Date) {
  return new Date(Date.UTC(monthStart.getUTCFullYear(), monthStart.getUTCMonth() + 1, 0));
}

@Injectable()
export class PayrollService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: OwnerAuditService,
    private readonly posting: AccountingPostingService,
  ) {}

  async prepare(scope: PayrollScope, actorUserId: string, dto: PreparePayrollDto) {
    const monthStart = parseIsoDateStrict(dto.month + '-01');
    const monthEnd = endOfMonth(monthStart);
    const lines = dto.lines.map(({ employeeId, grossMinor, withholdingMinor }) => ({ employeeId, grossMinor, withholdingMinor }))
      .sort((a, b) => a.employeeId.localeCompare(b.employeeId));
    const draftHash = createHash('sha256').update(JSON.stringify(lines)).digest('hex');

    return this.prisma.$transaction(async (tx) => {
      await this.lock(tx, scope.branchId, monthStart);
      const prior = await tx.payrollRun.findUnique({
        where: { branchId_monthStart: { branchId: scope.branchId, monthStart } }, include: runDetails,
      });
      if (prior?.organizationId === scope.organizationId && prior.draftHash === draftHash) return serializeRun(prior);
      if (prior?.status === 'POSTED' || (prior ? dto.expectedRevision !== prior.revision : dto.expectedRevision !== undefined)) {
        throw new ConflictException('Reload the current payroll draft before changing it.');
      }
      const branch = await this.branch(tx, scope);
      const employees = await tx.employee.findMany({
        where: { ...scope, id: { in: lines.map((line) => line.employeeId) }, hiredOn: { lte: monthEnd } },
        select: { id: true, code: true, fullName: true },
      });
      const byId = new Map(employees.map((employee) => [employee.id, employee]));
      if (byId.size !== lines.length) throw new BadRequestException('Choose employees hired in this branch by the end of the payroll month.');

      const amounts = lines.map((line) => {
        const employee = byId.get(line.employeeId)!;
        const grossMinor = BigInt(line.grossMinor);
        const withholdingMinor = BigInt(line.withholdingMinor);
        if (withholdingMinor > grossMinor) throw new BadRequestException('Withholding exceeds an employee’s gross pay.');
        return {
          employeeId: employee.id, employeeCode: employee.code, employeeName: employee.fullName,
          grossMinor, withholdingMinor, netMinor: grossMinor - withholdingMinor,
        };
      });
      const grossMinor = amounts.reduce((sum, line) => sum + line.grossMinor, 0n);
      const withholdingMinor = amounts.reduce((sum, line) => sum + line.withholdingMinor, 0n);
      const values = { grossMinor, withholdingMinor, netMinor: grossMinor - withholdingMinor, draftHash, preparedById: actorUserId };

      const run = prior
        ? await tx.payrollRun.update({
            where: { id: prior.id },
            data: { ...values, revision: { increment: 1 }, lines: { deleteMany: {}, create: amounts } },
            include: runDetails,
          })
        : await tx.payrollRun.create({
            data: { ...scope, ...values, monthStart, currency: branch.organization.baseCurrency, lines: { create: amounts } },
            include: runDetails,
          });
      await this.audit.record({
        ...scope, actorUserId, action: 'PAYROLL_DRAFT_SAVED', resourceType: 'PAYROLL_RUN', resourceId: run.id,
      }, tx);
      return serializeRun(run);
    });
  }

  async approve(scope: PayrollScope, id: string, actorUserId: string, expectedRevision: number) {
    const initial = await this.run(this.prisma, scope, id);
    return this.prisma.$transaction(async (tx) => {
      await this.lock(tx, scope.branchId, initial.monthStart);
      const run = await this.run(tx, scope, id);
      if (run.revision !== expectedRevision) throw new ConflictException('Review the latest payroll revision before approving it.');
      if (run.status === 'POSTED') return serializeRun(run);
      const { legalEntityId, timezone } = await this.branch(tx, scope);
      const monthEnd = endOfMonth(run.monthStart).toISOString().slice(0, 10);
      if (branchLocalDate(new Date(), timezone) <= monthEnd) {
        throw new ConflictException('The payroll month must end before posting.');
      }

      const lines: InternalAccountingLineInput[] = [{ accountCode: '6030', debitPaise: run.grossMinor }];
      if (run.withholdingMinor > 0n) lines.push({ accountCode: '2240', creditPaise: run.withholdingMinor });
      if (run.netMinor > 0n) lines.push({ accountCode: '2310', creditPaise: run.netMinor });
      const journal = await this.posting.postInternalEventInTx(tx, {
        ...scope, legalEntityId, actorUserId, sourceModule: 'payroll', sourceType: 'PAYROLL_RUN',
        sourceEntityType: 'PAYROLL_RUN', sourceEntityId: id, idempotencyKey: `payroll:${id}`,
        postingDate: monthEnd, description: 'Approved monthly payroll accrual', lines,
      });
      const posted = await tx.payrollRun.update({
        where: { id },
        data: { status: 'POSTED', approvedById: actorUserId, postedAt: new Date(), journalId: journal.journal.id },
        include: runDetails,
      });
      await this.audit.record({
        ...scope, actorUserId, action: 'PAYROLL_RUN_POSTED', resourceType: 'PAYROLL_RUN', resourceId: id,
        metadata: { journalId: posted.journalId },
      }, tx);
      return serializeRun(posted);
    });
  }

  async details(scope: PayrollScope, id: string) {
    return serializeRun(await this.run(this.prisma, scope, id));
  }

  async periods(scope: PayrollScope, before?: string) {
    const month = before ? parseIsoDateStrict(before + '-01') : undefined;
    const rows = await this.prisma.payrollRun.findMany({
      where: { ...scope, monthStart: month ? { lt: month } : undefined }, orderBy: { monthStart: 'desc' },
      take: 25,
      select: {
        id: true, branchId: true, monthStart: true, revision: true, status: true,
        grossMinor: true, withholdingMinor: true, netMinor: true, postedAt: true, journalId: true,
      },
    });
    const items = rows.slice(0, 24).map(({ monthStart, grossMinor, withholdingMinor, netMinor, ...row }) => ({
      ...row,
      monthStart: monthStart.toISOString(),
      month: monthStart.toISOString().slice(0, 7),
      grossMinor: grossMinor.toString(),
      withholdingMinor: withholdingMinor.toString(),
      netMinor: netMinor.toString(),
    }));
    return { items, nextCursor: rows[24] ? items[23].month : null };
  }

  async payslip(scope: PayrollScope, runId: string, employeeId: string) {
    const [run, branch] = await Promise.all([this.run(this.prisma, scope, runId), this.branch(this.prisma, scope)]);
    const line = run.lines.find((item) => item.employeeId === employeeId);
    if (run.status !== 'POSTED' || !line) throw new NotFoundException('Posted payslip was not found.');
    const currency = run.currency;
    const decimals = branch.organization.currencyExponent;
    const money = (amount: bigint) => `${currency} ${MoneyHelper.paiseToDecimalString(amount, decimals)}`;

    const pdf = new PDFDocument({ size: 'A4', margin: 50 });
    return new Promise<{ filename: string; content: Buffer }>((resolve, reject) => {
      const chunks: Buffer[] = [];
      pdf.on('data', (chunk) => chunks.push(chunk));
      pdf.once('error', reject);
      pdf.once('end', () => resolve({ filename: `payslip-${line.employeeCode}-${run.monthStart.toISOString().slice(0, 7)}.pdf`, content: Buffer.concat(chunks) }));
      pdf.fontSize(22).text('Staff payslip');
      pdf.moveDown().fontSize(12).text(branch.organization.name);
      pdf.text(`Payroll month ${run.monthStart.toISOString().slice(0, 7)}`);
      pdf.text(`${line.employeeName} (${line.employeeCode})`);
      pdf.moveDown().text(`Gross pay ${money(line.grossMinor)}`);
      pdf.text(`Tax withheld ${money(line.withholdingMinor)}`);
      pdf.text(`Net pay accrued ${money(line.netMinor)}`);
      pdf.end();
    });
  }

  private async branch(tx: Prisma.TransactionClient, scope: PayrollScope) {
    const branch = await tx.branch.findFirst({
      where: { id: scope.branchId, organizationId: scope.organizationId },
      select: { legalEntityId: true, timezone: true, organization: { select: { name: true, baseCurrency: true, currencyExponent: true } } },
    });
    if (!branch) throw new NotFoundException('Branch was not found.');
    return branch;
  }

  private async run(db: Prisma.TransactionClient, scope: PayrollScope, id: string) {
    const run = await db.payrollRun.findFirst({ where: { id, ...scope }, include: runDetails });
    if (!run) throw new NotFoundException('Payroll run was not found in this branch.');
    return run;
  }

  private async lock(tx: Prisma.TransactionClient, branchId: string, monthStart: Date) {
    const key = `forge-payroll:${branchId}:${monthStart.toISOString()}`;
    await tx.$queryRaw`SELECT 1 FROM (SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))) AS lock`;
  }
}
