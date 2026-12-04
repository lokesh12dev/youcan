import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { EquipmentAsset, EquipmentPosting, Prisma } from '@prisma/client';
import { createHash, randomUUID } from 'node:crypto';
import { MoneyHelper } from '../../common/money/money.helper';
import { PrismaService } from '../../prisma/prisma.service';
import { AccountingPostingService, InternalAccountingLineInput } from '../accounting/accounting-posting.service';
import { parseIsoDateStrict } from '../accounting/accounting.types';
import { FiscalPeriodService } from '../accounting/fiscal-period.service';
import { OwnerAuditService } from '../audit/owner-audit.service';
import { CapitalizeEquipmentDto, CreateEquipmentDto, DepreciateEquipmentDto, DisposeEquipmentDto, EquipmentMaintenanceDto } from './equipment.dto';

type EquipmentScope = { organizationId: string; branchId: string };
type EquipmentEvent = { kind: 'CAPITALIZATION'; dto: CapitalizeEquipmentDto }
  | { kind: 'DEPRECIATION'; dto: DepreciateEquipmentDto }
  | { kind: 'DISPOSAL'; dto: DisposeEquipmentDto };

const registerFields = {
  id: true, branchId: true, organizationId: true, name: true, assetTag: true, status: true,
  serialNumber: true, createdAt: true, createdById: true,
} satisfies Prisma.EquipmentAssetSelect;

function serializePosting({ idempotencyKey: _key, requestHash: _hash, amountMinor, ...posting }: EquipmentPosting) {
  return { ...posting, amountMinor: amountMinor.toString() };
}

function nextDepreciationDate(serviceDate: Date, monthsAlreadyPosted: number) {
  const firstMonthOffset = serviceDate.getUTCDate() === 1 ? 0 : 1;
  return new Date(Date.UTC(serviceDate.getUTCFullYear(),
    serviceDate.getUTCMonth() + firstMonthOffset + monthsAlreadyPosted + 1, 0));
}

@Injectable()
export class EquipmentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: OwnerAuditService,
    private readonly posting: AccountingPostingService,
    private readonly fiscal: FiscalPeriodService,
  ) {}

  async register(scope: EquipmentScope, actorUserId: string, dto: CreateEquipmentDto) {
    const name = dto.name.trim();
    if (!name) throw new BadRequestException('Equipment name is required.');
    try {
      return await this.prisma.$transaction(async (tx) => {
        const equipment = await tx.equipmentAsset.create({
          data: { ...scope, createdById: actorUserId, assetTag: dto.assetTag, name, serialNumber: dto.serialNumber?.trim() || null },
          select: registerFields,
        });
        await this.audit.record({
          ...scope, actorUserId, action: 'EQUIPMENT_REGISTERED', resourceType: 'EQUIPMENT', resourceId: equipment.id,
        }, tx);
        return equipment;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('This equipment tag already exists in the organization.');
      }
      throw error;
    }
  }

  async list(scope: EquipmentScope, after?: string) {
    const rows = await this.prisma.equipmentAsset.findMany({
      where: { ...scope, id: after ? { gt: after } : undefined },
      orderBy: { id: 'asc' }, take: 101, select: registerFields,
    });
    return { items: rows.slice(0, 100), nextCursor: rows[100] ? rows[99].id : null };
  }

  async recordMaintenance(scope: EquipmentScope, id: string, actorUserId: string, dto: EquipmentMaintenanceDto) {
    const title = dto.title.trim();
    const detail = dto.detail?.trim() || null;
    const serviceDate = parseIsoDateStrict(dto.date);
    const nextServiceDate = dto.nextServiceDate ? parseIsoDateStrict(dto.nextServiceDate) : null;
    if (!title || (nextServiceDate && nextServiceDate <= serviceDate)) {
      throw new BadRequestException('Maintenance requires a title and any next date must follow the service date.');
    }
    const requestHash = createHash('sha256').update(JSON.stringify({
      title, detail, serviceDate, nextServiceDate, resultingStatus: dto.resultingStatus,
    })).digest('hex');

    return this.prisma.$transaction(async (tx) => {
      await this.lock(tx, id);
      const asset = await this.asset(tx, scope, id);
      const existing = await tx.equipmentMaintenance.findUnique({
        where: { equipmentId_idempotencyKey: { equipmentId: id, idempotencyKey: dto.idempotencyKey } },
      });
      if (existing) {
        if (existing.requestHash !== requestHash) throw new ConflictException('Maintenance key is already in use.');
        return this.serializeMaintenance(existing);
      }
      if (asset.disposedOn) throw new ConflictException('Disposed equipment cannot be serviced.');
      const later = await tx.equipmentMaintenance.findFirst({
        where: { equipmentId: id, serviceDate: { gt: serviceDate } }, select: { id: true },
      });
      if (later) throw new ConflictException('Maintenance already exists for a later date.');
      const record = await tx.equipmentMaintenance.create({
        data: {
          equipmentId: id, recordedById: actorUserId, idempotencyKey: dto.idempotencyKey,
          requestHash, title, detail, serviceDate, nextServiceDate, resultingStatus: dto.resultingStatus,
        },
      });
      await tx.equipmentAsset.update({ where: { id }, data: { status: dto.resultingStatus } });
      await this.audit.record({
        ...scope, actorUserId, action: 'EQUIPMENT_MAINTENANCE_RECORDED', resourceType: 'EQUIPMENT', resourceId: id,
      }, tx);
      return this.serializeMaintenance(record);
    });
  }

  async listMaintenance(scope: EquipmentScope, id: string, after?: string) {
    await this.asset(this.prisma, scope, id);
    const rows = await this.prisma.equipmentMaintenance.findMany({
      where: { equipmentId: id, id: after ? { gt: after } : undefined },
      orderBy: { id: 'asc' }, take: 101,
    });
    return { items: rows.slice(0, 100).map((row) => this.serializeMaintenance(row)), nextCursor: rows[100] ? rows[99].id : null };
  }

  async financials(scope: EquipmentScope, id: string) {
    const asset = await this.asset(this.prisma, scope, id);
    const carryingMinor = asset.disposedOn || asset.acquisitionMinor === null
      ? 0n : asset.acquisitionMinor - asset.accumulatedMinor;
    const postings = await this.prisma.equipmentPosting.findMany({
      where: { equipmentId: id }, orderBy: [{ postingDate: 'asc' }, { createdAt: 'asc' }],
    });
    return {
      id, status: asset.status, capitalizedOn: asset.capitalizedOn, disposedOn: asset.disposedOn,
      acquisitionMinor: asset.acquisitionMinor?.toString() ?? null, residualMinor: asset.residualMinor?.toString() ?? null,
      usefulLifeMonths: asset.usefulLifeMonths, depreciatedMonths: asset.depreciatedMonths,
      accumulatedMinor: asset.accumulatedMinor.toString(), carryingMinor: carryingMinor.toString(),
      postings: postings.map(serializePosting),
    };
  }

  async post(scope: EquipmentScope, id: string, actorUserId: string, event: EquipmentEvent) {
    const { kind, dto } = event;
    const postingDate = parseIsoDateStrict(dto.date);
    const requestHash = createHash('sha256').update(JSON.stringify({
      kind, postingDate, terms: kind === 'CAPITALIZATION'
        ? [dto.acquisitionMinor, dto.residualMinor, dto.usefulLifeMonths, dto.financialAccountId]
        : kind === 'DISPOSAL' ? [dto.proceedsMinor, dto.financialAccountId ?? null] : [],
    })).digest('hex');
    return this.prisma.$transaction(async (tx) => {
      await this.lock(tx, id);
      const equipment = await this.asset(tx, scope, id);
      const previous = await tx.equipmentPosting.findUnique({
        where: { equipmentId_idempotencyKey: { equipmentId: id, idempotencyKey: dto.idempotencyKey } },
      });
      if (previous) {
        if (previous.requestHash !== requestHash) throw new ConflictException('Equipment posting key is already in use.');
        return serializePosting(previous);
      }
      if (equipment.disposedOn) throw new ConflictException('Equipment has already been disposed.');
      const legalEntityId = equipment.branch.legalEntityId;
      const prep = kind === 'CAPITALIZATION'
        ? await this.capitalization(tx, equipment, dto, postingDate)
        : kind === 'DEPRECIATION'
          ? this.depreciation(equipment, postingDate)
          : await this.disposal(tx, equipment, dto, postingDate);
      const postingId = randomUUID();
      let journalId: string | null = null;
      if (prep.lines.length) {
        const journal = await this.posting.postInternalEventInTx(tx, {
          ...scope, legalEntityId, actorUserId, sourceModule: 'equipment', sourceType: prep.sourceType,
          sourceEntityType: 'EQUIPMENT_POSTING', sourceEntityId: postingId, idempotencyKey: `equipment:${postingId}`,
          postingDate: dto.date, description: `${kind.toLowerCase()} of equipment ${equipment.assetTag}`,
          lines: prep.lines,
        });
        journalId = journal.journal.id;
      } else {
        await this.fiscal.resolvePeriodForPostingTx(tx, legalEntityId, postingDate);
      }
      const posting = await tx.equipmentPosting.create({
        data: {
          id: postingId, equipmentId: id, postedById: actorUserId, idempotencyKey: dto.idempotencyKey,
          requestHash, kind, postingDate, amountMinor: prep.amount, journalId,
        },
      });
      await tx.equipmentAsset.update({ where: { id }, data: prep.assetChange });
      await this.audit.record({
        ...scope, actorUserId, action: `EQUIPMENT_${kind}_POSTED`, resourceType: 'EQUIPMENT', resourceId: id,
        metadata: { postingId, journalId },
      }, tx);
      return serializePosting(posting);
    });
  }

  private async capitalization(
    tx: Prisma.TransactionClient, asset: Awaited<ReturnType<EquipmentService['asset']>>,
    dto: CapitalizeEquipmentDto, date: Date,
  ) {
    if (asset.capitalizedOn) throw new ConflictException('Equipment is already capitalized.');
    const acquisitionMinor = BigInt(dto.acquisitionMinor);
    const residualMinor = BigInt(dto.residualMinor);
    if (residualMinor > acquisitionMinor) throw new BadRequestException('Residual value exceeds acquisition cost.');
    const account = await this.financialAccount(tx, asset, dto.financialAccountId);
    return {
      sourceType: 'EQUIPMENT_CAPITALIZATION' as const,
      amount: acquisitionMinor,
      assetChange: { capitalizedOn: date, acquisitionMinor, residualMinor, usefulLifeMonths: dto.usefulLifeMonths },
      lines: [{ accountCode: '1510', debitPaise: acquisitionMinor }, { accountCode: account, creditPaise: acquisitionMinor }],
    };
  }

  private depreciation(asset: EquipmentAsset, date: Date) {
    const { capitalizedOn, acquisitionMinor, residualMinor, usefulLifeMonths, depreciatedMonths } = asset;
    if (!capitalizedOn || acquisitionMinor === null || residualMinor === null || !usefulLifeMonths) {
      throw new ConflictException('Capitalize the equipment before posting depreciation.');
    }
    if (depreciatedMonths >= usefulLifeMonths || asset.accumulatedMinor >= acquisitionMinor - residualMinor ||
        date.getTime() !== nextDepreciationDate(capitalizedOn, depreciatedMonths).getTime()) {
      throw new ConflictException('Use the next scheduled monthly depreciation date for an asset with remaining depreciable value.');
    }
    const total = MoneyHelper.roundHalfUpDivision((acquisitionMinor - residualMinor) * BigInt(depreciatedMonths + 1),
      BigInt(usefulLifeMonths));
    const amount = total - asset.accumulatedMinor;
    return {
      sourceType: 'DEPRECIATION' as const, amount,
      assetChange: { accumulatedMinor: total, depreciatedMonths: depreciatedMonths + 1 },
      lines: amount ? [{ accountCode: '6100', debitPaise: amount }, { accountCode: '1519', creditPaise: amount }] : [],
    };
  }

  private async disposal(
    tx: Prisma.TransactionClient, asset: Awaited<ReturnType<EquipmentService['asset']>>,
    dto: DisposeEquipmentDto, date: Date,
  ) {
    const { capitalizedOn, acquisitionMinor, residualMinor, usefulLifeMonths, accumulatedMinor, depreciatedMonths } = asset;
    if (!capitalizedOn || acquisitionMinor === null || residualMinor === null || !usefulLifeMonths || date < capitalizedOn) {
      throw new ConflictException('Capitalize the equipment before disposal and use a valid disposal date.');
    }
    if (depreciatedMonths &&
        date < nextDepreciationDate(capitalizedOn, depreciatedMonths - 1)) {
      throw new ConflictException('Disposal date precedes posted depreciation.');
    }
    const firstOfDisposalMonth = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
    if (accumulatedMinor < acquisitionMinor - residualMinor &&
        nextDepreciationDate(capitalizedOn, depreciatedMonths) < firstOfDisposalMonth) {
      throw new ConflictException('Post depreciation for earlier months before disposing of the equipment.');
    }
    const proceeds = BigInt(dto.proceedsMinor);
    if ((proceeds > 0n) !== Boolean(dto.financialAccountId)) {
      throw new BadRequestException('Specify a financial account only when proceeds were collected.');
    }
    const difference = proceeds - (acquisitionMinor - accumulatedMinor);
    const lines: InternalAccountingLineInput[] = [{ accountCode: '1510', creditPaise: acquisitionMinor }];
    if (accumulatedMinor > 0n) lines.push({ accountCode: '1519', debitPaise: accumulatedMinor });
    if (proceeds > 0n) lines.push({ accountCode: await this.financialAccount(tx, asset, dto.financialAccountId!), debitPaise: proceeds });
    if (difference > 0n) lines.push({ accountCode: '4910', creditPaise: difference });
    if (difference < 0n) lines.push({ accountCode: '6190', debitPaise: -difference });
    return {
      sourceType: 'EQUIPMENT_DISPOSAL' as const, amount: proceeds,
      assetChange: { disposedOn: date, status: 'DISPOSED' as const }, lines,
    };
  }

  private async financialAccount(
    tx: Prisma.TransactionClient, asset: Awaited<ReturnType<EquipmentService['asset']>>, id: string,
  ) {
    const account = await tx.bankAccountProfile.findFirst({
      where: {
        id, organizationId: asset.organizationId, legalEntityId: asset.branch.legalEntityId,
        isActive: true, currency: asset.branch.organization.baseCurrency,
        OR: [{ branchId: asset.branchId }, { branchId: null }],
        glAccount: { accountType: 'ASSET', isActive: true, OR: [{ isBankAccount: true }, { isCashAccount: true }] },
      },
      select: { glAccount: { select: { code: true } } },
    });
    if (!account) throw new BadRequestException('Select an active cash or bank account for this branch.');
    return account.glAccount.code;
  }

  private async asset(tx: Prisma.TransactionClient, scope: EquipmentScope, id: string) {
    const asset = await tx.equipmentAsset.findFirst({
      where: { ...scope, id },
      include: { branch: { select: { legalEntityId: true, organization: { select: { baseCurrency: true } } } } },
    });
    if (!asset) throw new NotFoundException('Equipment was not found in this branch.');
    return asset;
  }

  private async lock(tx: Prisma.TransactionClient, id: string) {
    const key = `forge-equipment:${id}`;
    await tx.$queryRaw`SELECT 1 FROM (SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))) AS lock`;
  }

  private serializeMaintenance<T extends { idempotencyKey: string; requestHash: string }>({
    idempotencyKey: _key, requestHash: _hash, ...record
  }: T) {
    return record;
  }
}
