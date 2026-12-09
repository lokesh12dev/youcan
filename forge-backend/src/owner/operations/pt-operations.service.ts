import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  JournalSourceType,
  Prisma,
  PtAppointmentStatus,
  PtLedgerEntryType,
  TaxMode,
} from '@prisma/client';
import { MoneyHelper } from '../../common/money/money.helper';
import { PrismaService } from '../../prisma/prisma.service';
import { AccountingPostingService } from '../accounting/accounting-posting.service';
import { AccountingSetupService } from '../accounting/accounting-setup.service';
import { OwnerAuditService } from '../audit/owner-audit.service';
import { cancelObsoleteSourceCommJobsTx } from '../communication/communication-lifecycle.util';
import { BillingService } from '../finance/billing.service';
import {
  addDaysUtc,
  allocateOperationalNumberTx,
  assertBranchInEntityTx,
  formatDateIso,
  parseIsoDateStrict,
  resolveEffectiveBranchFilter,
  toMoney,
} from '../finance/finance.helpers';
import { OwnerResolvedContext } from '../rbac/owner-rbac.decorator';
import {
  AssignTrainerDto,
  CancelPtAppointmentDto,
  CompletePtSessionDto,
  CreatePtAppointmentDto,
  CreateTrainingPackageDto,
  PurchasePtPackageDto,
  ReschedulePtAppointmentDto,
  SetTrainerAvailabilityDto,
} from './phase4.dto';

@Injectable()
export class PtOperationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly setupService: AccountingSetupService,
    private readonly postingService: AccountingPostingService,
    private readonly billingService: BillingService,
    private readonly auditService: OwnerAuditService,
  ) {}

  async listTrainersAndAssignments(
    organizationId: string,
    branchId?: string,
    ownerCtx?: OwnerResolvedContext,
  ) {
    const effBranchId = ownerCtx
      ? resolveEffectiveBranchFilter(ownerCtx, branchId, true)
      : branchId;

    const [orgMembers, assignments, availability] = await Promise.all([
      this.prisma.orgMembership.findMany({
        where: {
          organizationId,
          isActive: true,
          role: 'TRAINER',
        },
        include: {
          user: { select: { id: true, name: true, email: true } },
          branchScopes: { include: { branch: { select: { id: true, code: true, name: true } } } },
        },
      }),
      this.prisma.trainerAssignment.findMany({
        where: {
          organizationId,
          status: 'ACTIVE',
          ...(effBranchId ? { branchId: effBranchId } : {}),
        },
        include: {
          customer: { select: { id: true, customerCode: true, fullName: true } },
          trainer: { select: { id: true, name: true } },
          branch: { select: { id: true, code: true, name: true } },
        },
        orderBy: { startedAt: 'desc' },
      }),
      this.prisma.trainerAvailability.findMany({
        where: {
          organizationId,
          isActive: true,
          ...(effBranchId ? { branchId: effBranchId } : {}),
        },
        include: {
          trainer: { select: { id: true, name: true } },
          branch: { select: { id: true, code: true, name: true } },
        },
        orderBy: [{ trainerUserId: 'asc' }, { dayOfWeek: 'asc' }, { startTimeMinutes: 'asc' }],
      }),
    ]);

    return {
      trainers: orgMembers.map((m) => ({
        userId: m.user.id,
        name: m.user.name,
        email: m.user.email,
        scopeMode: m.scopeMode,
        branches: m.branchScopes.map((bs) => bs.branch),
        activeAssignedClients: assignments.filter((a) => a.trainerUserId === m.user.id).length,
      })),
      assignments,
      availability,
    };
  }

  async assignTrainer(
    organizationId: string,
    actorUserId: string,
    dto: AssignTrainerDto,
    ownerCtx?: OwnerResolvedContext,
  ) {
    if (ownerCtx && dto.branchId) {
      resolveEffectiveBranchFilter(ownerCtx, dto.branchId, false);
    }

    const assignment = await this.prisma.$transaction(async (tx) => {
      const [customer, trainerMembership] = await Promise.all([
        tx.customer.findFirst({
          where: { id: dto.customerId, organizationId },
        }),
        tx.orgMembership.findFirst({
          where: {
            organizationId,
            userId: dto.trainerUserId,
            isActive: true,
          },
          include: { user: { select: { id: true, name: true } } },
        }),
      ]);
      if (!customer) throw new NotFoundException('Customer not found.');
      if (!trainerMembership) {
        throw new NotFoundException('Trainer does not belong to this organization.');
      }

      const branchId = dto.branchId ?? customer.homeBranchId ?? null;

      await tx.trainerAssignment.updateMany({
        where: {
          organizationId,
          customerId: customer.id,
          status: 'ACTIVE',
        },
        data: { status: 'ENDED', endedAt: new Date() },
      });

      const created = await tx.trainerAssignment.create({
        data: {
          organizationId,
          branchId,
          customerId: customer.id,
          trainerUserId: dto.trainerUserId,
          status: 'ACTIVE',
          notes: dto.notes?.trim() || null,
          assignedByUserId: actorUserId,
        },
        include: {
          customer: { select: { id: true, customerCode: true, fullName: true } },
          trainer: { select: { id: true, name: true } },
        },
      });

      await tx.customer.update({
        where: { id: customer.id },
        data: { assignedTrainerUserId: dto.trainerUserId },
      });

      if (customer.linkedUserId && branchId) {
        const br = await tx.branch.findUnique({ where: { id: branchId } });
        if (br?.directoryGymId) {
          await tx.gymMembership.updateMany({
            where: { userId: customer.linkedUserId, gymId: br.directoryGymId },
            data: { trainerId: dto.trainerUserId },
          });
        }
      }
      return created;
    });

    await this.auditService.record({
      organizationId,
      branchId: assignment.branchId ?? undefined,
      actorUserId,
      action: 'TRAINER_ASSIGNED',
      resourceType: 'TRAINER_ASSIGNMENT',
      resourceId: assignment.id,
      metadata: {
        customerId: dto.customerId,
        trainerUserId: dto.trainerUserId,
      },
    });
    return assignment;
  }

  async setTrainerAvailability(
    organizationId: string,
    actorUserId: string,
    dto: SetTrainerAvailabilityDto,
    ownerCtx?: OwnerResolvedContext,
  ) {
    if (ownerCtx) resolveEffectiveBranchFilter(ownerCtx, dto.branchId, false);
    if (dto.endTimeMinutes <= dto.startTimeMinutes) {
      throw new BadRequestException('endTimeMinutes must be > startTimeMinutes.');
    }

    const branch = await this.prisma.branch.findFirst({
      where: { id: dto.branchId, organizationId },
    });
    if (!branch) throw new NotFoundException('Branch not found.');

    const created = await this.prisma.trainerAvailability.create({
      data: {
        organizationId,
        branchId: branch.id,
        trainerUserId: dto.trainerUserId,
        dayOfWeek: dto.dayOfWeek,
        startTimeMinutes: dto.startTimeMinutes,
        endTimeMinutes: dto.endTimeMinutes,
        isActive: true,
      },
      include: {
        trainer: { select: { id: true, name: true } },
        branch: { select: { id: true, code: true, name: true } },
      },
    });

    await this.auditService.record({
      organizationId,
      branchId: branch.id,
      actorUserId,
      action: 'TRAINER_AVAILABILITY_SET',
      resourceType: 'TRAINER_AVAILABILITY',
      resourceId: created.id,
      metadata: {
        trainerUserId: dto.trainerUserId,
        dayOfWeek: dto.dayOfWeek,
        startTimeMinutes: dto.startTimeMinutes,
        endTimeMinutes: dto.endTimeMinutes,
      },
    });
    return created;
  }

  async createTrainingPackage(
    organizationId: string,
    actorUserId: string,
    dto: CreateTrainingPackageDto,
  ) {
    const { organization, legalEntity } = await this.setupService.resolveEntity(
      organizationId,
      dto.legalEntityId,
    );
    if (dto.branchId) {
      await this.prisma.$transaction((tx) =>
        assertBranchInEntityTx(tx, organizationId, legalEntity.id, dto.branchId!),
      );
    }

    const pricePaise = MoneyHelper.parseMinorUnitsInput(dto.pricePaiseStr);
    const commPaise = MoneyHelper.parseMinorUnitsInput(
      dto.commissionPerSessionPaiseStr ?? '0',
    );
    const code = dto.code.trim().toUpperCase();

    const dup = await this.prisma.trainingPackage.findUnique({
      where: { legalEntityId_code: { legalEntityId: legalEntity.id, code } },
    });
    if (dup) throw new ConflictException(`Training package code ${code} already exists.`);

    const pkg = await this.prisma.trainingPackage.create({
      data: {
        organizationId,
        legalEntityId: legalEntity.id,
        branchId: dto.branchId ?? null,
        code,
        name: dto.name.trim(),
        totalSessions: dto.totalSessions,
        validityDays: dto.validityDays,
        pricePaise,
        currency: organization.baseCurrency,
        taxCodeId: dto.taxCodeId ?? null,
        taxMode: dto.taxMode ?? TaxMode.NONE,
        commissionPerSessionPaise: commPaise,
        allowPackageFreeze: Boolean(dto.allowPackageFreeze),
        description: dto.description?.trim() || null,
        isActive: true,
      },
      include: {
        branch: { select: { id: true, code: true, name: true } },
        taxCode: { select: { id: true, code: true, name: true, rateBps: true } },
      },
    });

    await this.auditService.record({
      organizationId,
      branchId: pkg.branchId ?? undefined,
      actorUserId,
      action: 'PT_PACKAGE_CREATED',
      resourceType: 'TRAINING_PACKAGE',
      resourceId: pkg.id,
      metadata: { code: pkg.code, totalSessions: pkg.totalSessions },
    });

    return {
      id: pkg.id,
      organizationId: pkg.organizationId,
      legalEntityId: pkg.legalEntityId,
      code: pkg.code,
      name: pkg.name,
      totalSessions: pkg.totalSessions,
      validityDays: pkg.validityDays,
      currency: pkg.currency,
      taxMode: pkg.taxMode,
      allowPackageFreeze: pkg.allowPackageFreeze,
      description: pkg.description,
      isActive: pkg.isActive,
      branch: pkg.branch,
      taxCode: pkg.taxCode,
      price: toMoney(pkg.pricePaise, organization.baseCurrency, organization.currencyExponent),
      commissionPerSession: toMoney(
        pkg.commissionPerSessionPaise,
        organization.baseCurrency,
        organization.currencyExponent,
      ),
    };
  }

  async listTrainingPackages(organizationId: string, legalEntityId?: string) {
    const { organization, legalEntity } = await this.setupService.resolveEntity(
      organizationId,
      legalEntityId,
    );
    const pkgs = await this.prisma.trainingPackage.findMany({
      where: { legalEntityId: legalEntity.id, isActive: true },
      include: {
        branch: { select: { id: true, code: true, name: true } },
        taxCode: { select: { id: true, code: true, name: true, rateBps: true } },
      },
      orderBy: [{ totalSessions: 'asc' }, { pricePaise: 'asc' }],
    });

    return pkgs.map((p) => ({
      id: p.id,
      code: p.code,
      name: p.name,
      totalSessions: p.totalSessions,
      validityDays: p.validityDays,
      allowPackageFreeze: p.allowPackageFreeze,
      taxMode: p.taxMode,
      branch: p.branch,
      taxCode: p.taxCode,
      price: toMoney(p.pricePaise, organization.baseCurrency, organization.currencyExponent),
      commissionPerSession: toMoney(
        p.commissionPerSessionPaise,
        organization.baseCurrency,
        organization.currencyExponent,
      ),
    }));
  }

  /**
   * Purchases a PT package for a member:
   * - Books full package invoice into Unearned Liability (2110) via PT_DEFERRED_INVOICE PostingRule
   *   (no calendar RevenueRecognitionSchedule!)
   * - Credits initial +N sessions in PtPackageLedger
   */
  async purchasePtPackage(
    organizationId: string,
    actorUserId: string,
    dto: PurchasePtPackageDto,
    ownerCtx?: OwnerResolvedContext,
  ) {
    const { organization, legalEntity } = await this.setupService.resolveEntity(
      organizationId,
      dto.legalEntityId,
    );
    if (ownerCtx) resolveEffectiveBranchFilter(ownerCtx, dto.branchId, false);
    const startDate = parseIsoDateStrict(dto.startDate);

    const created = await this.prisma.$transaction(async (tx) => {
      await assertBranchInEntityTx(tx, organizationId, legalEntity.id, dto.branchId);
      const [customer, pkg] = await Promise.all([
        tx.customer.findFirst({ where: { id: dto.customerId, organizationId } }),
        tx.trainingPackage.findFirst({
          where: { id: dto.packageId, legalEntityId: legalEntity.id, isActive: true },
          include: { taxCode: true },
        }),
      ]);
      if (!customer) throw new NotFoundException('Customer not found.');
      if (!pkg) throw new NotFoundException('Training package not found.');

      const calc = MoneyHelper.calculateLineTotals({
        quantityMilliUnits: 1000,
        unitPricePaise: pkg.pricePaise,
        discountPaise: 0n,
        taxMode: pkg.taxMode,
        taxRateBps: pkg.taxCode?.rateBps ?? 0,
      });

      const defCode = await this.setupService.resolvePostingAccountCodeTx(
        tx,
        organizationId,
        legalEntity.id,
        'PT_DEFERRED_INVOICE',
        'CREDIT',
        '2110',
      );
      const revCode = await this.setupService.resolvePostingAccountCodeTx(
        tx,
        organizationId,
        legalEntity.id,
        'PT_SESSION_DELIVERED',
        'CREDIT',
        '4020',
      );
      const [defAcct, revAcct] = await Promise.all([
        tx.account.findFirst({ where: { legalEntityId: legalEntity.id, code: defCode } }),
        tx.account.findFirst({ where: { legalEntityId: legalEntity.id, code: revCode } }),
      ]);
      if (!defAcct || !revAcct) {
        throw new BadRequestException(`PT GL accounts ${defCode}/${revCode} missing.`);
      }

      const expiryDate = addDaysUtc(startDate, pkg.validityDays - 1);
      const contractNumber = await allocateOperationalNumberTx(
        tx,
        organizationId,
        legalEntity.id,
        'PT',
        'PT',
      );

      // Post deferred PT liability invoice crediting 2110 directly (delivery-based recognition)
      const inv = await this.billingService.createInvoiceInTx(
        tx,
        organizationId,
        legalEntity.id,
        actorUserId,
        {
          legalEntityId: legalEntity.id,
          branchId: dto.branchId,
          customerId: customer.id,
          invoiceType: 'PERSONAL_TRAINING',
          issueDate: dto.startDate,
          serviceStartDate: dto.startDate,
          serviceEndDate: formatDateIso(expiryDate),
          dueDate: dto.startDate,
          postImmediately: dto.postInvoiceImmediately !== false,
          notes: `PT Package ${contractNumber} (${pkg.totalSessions} sessions) — deferred until session delivery`,
          lines: [
            {
              description: `${pkg.name} (${pkg.totalSessions} PT Sessions)`,
              accountId: defAcct.id,
              deferRevenue: false,
              quantity: '1',
              unitPricePaiseStr: pkg.pricePaise.toString(),
              taxCodeId: pkg.taxCodeId ?? undefined,
              taxMode: pkg.taxMode,
            },
          ],
        },
      );

      const contract = await tx.trainingPackageContract.create({
        data: {
          organizationId,
          legalEntityId: legalEntity.id,
          branchId: dto.branchId,
          customerId: customer.id,
          packageId: pkg.id,
          assignedTrainerUserId:
            dto.assignedTrainerUserId ?? customer.assignedTrainerUserId ?? null,
          contractNumber,
          packageNameSnapshot: pkg.name,
          totalSessions: pkg.totalSessions,
          priceSnapshotPaise: pkg.pricePaise,
          taxExcludedBasePaise: calc.taxableBasePaise,
          startDate,
          expiryDate,
          status: 'ACTIVE', // Package sessions track payment status on invoice; delivery posts GL
          invoiceId: inv.id,
          deferredAccountId: defAcct.id,
          revenueAccountId: revAcct.id,
          createdByUserId: actorUserId,
        },
      });

      await tx.ptPackageLedger.create({
        data: {
          organizationId,
          packageContractId: contract.id,
          customerId: customer.id,
          entryType: 'PACKAGE_PURCHASED',
          sessionsDelta: pkg.totalSessions,
          reservedDelta: 0,
          recognizedAmountPaise: 0n,
          note: `Purchased ${pkg.name} (${pkg.totalSessions} sessions, deferred base ${calc.taxableBasePaise} paise)`,
          idempotencyKey: `pt-purchase:${contract.id}`,
          actorUserId,
        },
      });

      return contract.id;
    });

    await this.auditService.record({
      organizationId,
      branchId: dto.branchId,
      actorUserId,
      action: 'PT_PACKAGE_PURCHASED',
      resourceType: 'PT_PACKAGE_CONTRACT',
      resourceId: created,
      metadata: {
        customerId: dto.customerId,
        packageId: dto.packageId,
      },
    });

    return this.getPtContractLedger(organizationId, created);
  }

  private async computeLedgerBalancesTx(
    tx: Prisma.TransactionClient,
    packageContractId: string,
  ) {
    const entries = await tx.ptPackageLedger.findMany({
      where: { packageContractId },
      orderBy: { createdAt: 'asc' },
    });
    let remainingTotal = 0;
    let reserved = 0;
    let recognizedPaise = 0n;
    let completedCount = 0;
    for (const e of entries) {
      remainingTotal += e.sessionsDelta;
      reserved += e.reservedDelta;
      recognizedPaise += e.recognizedAmountPaise;
      if (e.entryType === 'SESSION_COMPLETED' || e.entryType === 'NO_SHOW_CHARGED') {
        completedCount += 1;
      }
    }
    return {
      remainingTotal,
      reserved,
      available: remainingTotal - reserved,
      recognizedPaise,
      completedCount,
    };
  }

  /**
   * Books a PT appointment with row-level lock on TrainingPackageContract
   * + trainer conflict detection + availability window enforcement.
   */
  async createAppointment(
    organizationId: string,
    actorUserId: string,
    dto: CreatePtAppointmentDto,
    ownerCtx?: OwnerResolvedContext,
  ) {
    if (ownerCtx) resolveEffectiveBranchFilter(ownerCtx, dto.branchId, false);
    const startAt = new Date(dto.scheduledStartIso);
    const endAt = new Date(dto.scheduledEndIso);
    if (Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime()) || endAt <= startAt) {
      throw new BadRequestException('Invalid scheduledStartIso / scheduledEndIso window.');
    }

    const apptId = await this.prisma.$transaction(async (tx) => {
      const branch = await tx.branch.findFirst({
        where: { id: dto.branchId, organizationId },
      });
      if (!branch) throw new NotFoundException('Branch not found.');

      const customer = await tx.customer.findFirst({
        where: { id: dto.customerId, organizationId },
      });
      if (!customer) throw new NotFoundException('Customer not found.');

      // Lock trainer user row to serialize conflicting bookings
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${dto.trainerUserId} FOR UPDATE`;

      // Trainer overlap conflict check
      const overlap = await tx.trainingAppointment.findFirst({
        where: {
          organizationId,
          trainerUserId: dto.trainerUserId,
          status: { in: ['SCHEDULED', 'CONFIRMED', 'CHECKED_IN'] },
          scheduledStartAt: { lt: endAt },
          scheduledEndAt: { gt: startAt },
        },
      });
      if (overlap) {
        throw new ConflictException(
          `Trainer already has an overlapping session (${overlap.scheduledStartAt.toISOString()} - ${overlap.scheduledEndAt.toISOString()}).`,
        );
      }

      // Enforce TrainerAvailability when configured for this trainer & branch
      const availRules = await tx.trainerAvailability.findMany({
        where: {
          organizationId,
          branchId: branch.id,
          trainerUserId: dto.trainerUserId,
          isActive: true,
        },
      });
      if (availRules.length > 0) {
        const dow = startAt.getUTCDay();
        const startMins = startAt.getUTCHours() * 60 + startAt.getUTCMinutes();
        const endMins = endAt.getUTCHours() * 60 + endAt.getUTCMinutes();
        const fits = availRules.some(
          (r) =>
            r.dayOfWeek === dow &&
            startMins >= r.startTimeMinutes &&
            endMins <= r.endTimeMinutes,
        );
        if (!fits) {
          throw new ConflictException(
            'Requested time slot falls outside configured trainer availability hours.',
          );
        }
      }

      if (dto.packageContractId) {
        await tx.$queryRaw`SELECT id FROM "TrainingPackageContract" WHERE id = ${dto.packageContractId} FOR UPDATE`;
        const pkgContract = await tx.trainingPackageContract.findFirst({
          where: {
            id: dto.packageContractId,
            organizationId,
            customerId: customer.id,
          },
        });
        if (!pkgContract) throw new NotFoundException('PT package contract not found.');
        if (pkgContract.status !== 'ACTIVE') {
          throw new ConflictException(
            `Cannot book against PT package in status ${pkgContract.status}.`,
          );
        }
        const dayOnly = parseIsoDateStrict(formatDateIso(startAt));
        if (dayOnly > pkgContract.expiryDate) {
          throw new ConflictException(
            `PT package expired on ${formatDateIso(pkgContract.expiryDate)}.`,
          );
        }

        const bal = await this.computeLedgerBalancesTx(tx, pkgContract.id);
        if (bal.available < 1) {
          throw new ConflictException(
            `Insufficient available PT sessions (remaining=${bal.remainingTotal}, reserved=${bal.reserved}).`,
          );
        }

        const appt = await tx.trainingAppointment.create({
          data: {
            organizationId,
            branchId: branch.id,
            customerId: customer.id,
            trainerUserId: dto.trainerUserId,
            packageContractId: pkgContract.id,
            scheduledStartAt: startAt,
            scheduledEndAt: endAt,
            status: 'SCHEDULED',
            notes: dto.notes?.trim() || null,
            createdByUserId: actorUserId,
          },
        });

        await tx.ptPackageLedger.create({
          data: {
            organizationId,
            packageContractId: pkgContract.id,
            customerId: customer.id,
            appointmentId: appt.id,
            entryType: 'SESSION_RESERVED',
            sessionsDelta: 0,
            reservedDelta: 1,
            recognizedAmountPaise: 0n,
            note: `Reserved session for ${startAt.toISOString()}`,
            idempotencyKey: `pt-reserve:${appt.id}`,
            actorUserId,
          },
        });
        return appt.id;
      }

      const appt = await tx.trainingAppointment.create({
        data: {
          organizationId,
          branchId: branch.id,
          customerId: customer.id,
          trainerUserId: dto.trainerUserId,
          packageContractId: null,
          scheduledStartAt: startAt,
          scheduledEndAt: endAt,
          status: 'SCHEDULED',
          notes: dto.notes?.trim() || null,
          createdByUserId: actorUserId,
        },
      });
      return appt.id;
    });

    await this.auditService.record({
      organizationId,
      branchId: dto.branchId,
      actorUserId,
      action: 'PT_APPOINTMENT_BOOKED',
      resourceType: 'TRAINING_APPOINTMENT',
      resourceId: apptId,
      metadata: {
        customerId: dto.customerId,
        trainerUserId: dto.trainerUserId,
        packageContractId: dto.packageContractId ?? null,
      },
    });

    return this.getAppointmentById(organizationId, apptId);
  }

  /**
   * Completes a PT session (or charges a No-Show) atomically:
   * - Releases reservation & consumes 1 session from PtPackageLedger
   * - Recognizes pro-rata deferred revenue (DR 2110 -> CR 4020) via PostingRule
   */
  async completeAppointment(
    organizationId: string,
    actorUserId: string,
    appointmentId: string,
    dto: CompletePtSessionDto,
    ownerCtx?: OwnerResolvedContext,
  ) {
    const res = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "TrainingAppointment" WHERE id = ${appointmentId} FOR UPDATE`;
      const appt = await tx.trainingAppointment.findFirst({
        where: { id: appointmentId, organizationId },
        include: { customer: true },
      });
      if (!appt) throw new NotFoundException('Training appointment not found.');
      if (ownerCtx) {
        if (!ownerCtx.roles.includes('OWNER') && !ownerCtx.roles.includes('BRANCH_MANAGER') && !ownerCtx.roles.includes('ACCOUNTANT')) {
          if (appt.trainerUserId !== actorUserId) {
            throw new ForbiddenException('Trainers may only complete their own sessions.');
          }
        }
        resolveEffectiveBranchFilter(ownerCtx, appt.branchId, false);
      }

      if (appt.status !== 'SCHEDULED' && appt.status !== 'CHECKED_IN') {
        throw new ConflictException(
          `Appointment already finalized with status ${appt.status}.`,
        );
      }

      const isChargeable =
        dto.outcome === 'COMPLETED' || Boolean(dto.chargeNoShow);
      const nextApptStatus: PtAppointmentStatus =
        dto.outcome === 'COMPLETED' ? 'COMPLETED' : 'NO_SHOW';

      let journalEntryId: string | null = null;
      let recognizedPaise = 0n;

      if (appt.packageContractId) {
        await tx.$queryRaw`SELECT id FROM "TrainingPackageContract" WHERE id = ${appt.packageContractId} FOR UPDATE`;
        const contract = await tx.trainingPackageContract.findUniqueOrThrow({
          where: { id: appt.packageContractId },
        });
        const bal = await this.computeLedgerBalancesTx(tx, contract.id);

        if (isChargeable) {
          if (bal.remainingTotal < 1) {
            throw new ConflictException('No remaining sessions in PT package.');
          }

          const isLastSession = bal.remainingTotal === 1;
          const unitBase =
            contract.taxExcludedBasePaise / BigInt(contract.totalSessions);
          recognizedPaise = isLastSession
            ? contract.taxExcludedBasePaise - bal.recognizedPaise
            : unitBase;

          const branch = await tx.branch.findUniqueOrThrow({ where: { id: appt.branchId } });
          if (recognizedPaise > 0n) {
            const drCode = await this.setupService.resolvePostingAccountCodeTx(
              tx,
              organizationId,
              branch.legalEntityId,
              'PT_SESSION_DELIVERED',
              'DEBIT',
              '2110',
            );
            const crCode = await this.setupService.resolvePostingAccountCodeTx(
              tx,
              organizationId,
              branch.legalEntityId,
              'PT_SESSION_DELIVERED',
              'CREDIT',
              '4020',
            );
            const posting = await this.postingService.postInternalEventInTx(tx, {
              organizationId,
              legalEntityId: branch.legalEntityId,
              actorUserId,
              branchId: appt.branchId,
              sourceModule: 'PT_OPERATIONS',
              sourceType: JournalSourceType.PT_SESSION_DELIVERY,
              sourceEntityType: 'TRAINING_APPOINTMENT',
              sourceEntityId: appt.id,
              documentNumber: contract.contractNumber,
              idempotencyKey: `pt-deliver:${appt.id}`,
              postingDate: dto.recognitionDate ?? formatDateIso(new Date()),
              description: `PT ${dto.outcome === 'NO_SHOW' ? 'Chargeable No-Show' : 'Session Completed'} (${contract.contractNumber}) — ${appt.customer.fullName}`,
              lines: [
                {
                  accountCode: drCode,
                  branchId: appt.branchId,
                  debitPaise: recognizedPaise,
                  description: `Release Unearned PT Revenue (${contract.contractNumber})`,
                },
                {
                  accountCode: crCode,
                  branchId: appt.branchId,
                  creditPaise: recognizedPaise,
                  description: `Earned Personal Training Revenue (${contract.contractNumber})`,
                },
              ],
            });
            journalEntryId = posting.journal.id;
          }

          await tx.ptPackageLedger.create({
            data: {
              organizationId,
              packageContractId: contract.id,
              customerId: appt.customerId,
              appointmentId: appt.id,
              entryType:
                dto.outcome === 'NO_SHOW'
                  ? PtLedgerEntryType.NO_SHOW_CHARGED
                  : PtLedgerEntryType.SESSION_COMPLETED,
              sessionsDelta: -1,
              reservedDelta: bal.reserved > 0 ? -1 : 0,
              recognizedAmountPaise: recognizedPaise,
              journalEntryId,
              note:
                dto.note?.trim() ||
                `${dto.outcome} session consumed & recognized ${recognizedPaise} paise`,
              idempotencyKey: `pt-complete:${appt.id}`,
              actorUserId,
            },
          });

          if (bal.remainingTotal - 1 <= 0) {
            await tx.trainingPackageContract.update({
              where: { id: contract.id },
              data: { status: 'EXHAUSTED' },
            });
          }
        } else {
          // Non-chargeable No-Show releases reserved slot only
          if (bal.reserved > 0) {
            await tx.ptPackageLedger.create({
              data: {
                organizationId,
                packageContractId: contract.id,
                customerId: appt.customerId,
                appointmentId: appt.id,
                entryType: 'SESSION_RELEASED',
                sessionsDelta: 0,
                reservedDelta: -1,
                recognizedAmountPaise: 0n,
                note: dto.note?.trim() || 'Non-chargeable no-show reservation released',
                idempotencyKey: `pt-release-ns:${appt.id}`,
                actorUserId,
              },
            });
          }
        }
      }

      await tx.trainingAppointment.update({
        where: { id: appt.id },
        data: {
          status: nextApptStatus,
          chargeNoShow: Boolean(dto.chargeNoShow),
          completedAt: new Date(),
        },
      });

      return { appointmentId: appt.id, journalEntryId, recognizedPaise };
    });

    await this.auditService.record({
      organizationId,
      actorUserId,
      action: `PT_APPOINTMENT_${dto.outcome}`,
      resourceType: 'TRAINING_APPOINTMENT',
      resourceId: appointmentId,
      metadata: {
        recognizedPaiseStr: res.recognizedPaise.toString(),
        journalEntryId: res.journalEntryId,
      },
    });

    return this.getAppointmentById(organizationId, appointmentId);
  }

  async cancelAppointment(
    organizationId: string,
    actorUserId: string,
    appointmentId: string,
    dto: CancelPtAppointmentDto,
  ) {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "TrainingAppointment" WHERE id = ${appointmentId} FOR UPDATE`;
      const appt = await tx.trainingAppointment.findFirst({
        where: { id: appointmentId, organizationId },
      });
      if (!appt) throw new NotFoundException('Appointment not found.');
      if (appt.status !== 'SCHEDULED' && appt.status !== 'CHECKED_IN') {
        throw new ConflictException(`Cannot cancel appointment in status ${appt.status}.`);
      }

      if (appt.packageContractId) {
        const bal = await this.computeLedgerBalancesTx(tx, appt.packageContractId);
        if (bal.reserved > 0) {
          await tx.ptPackageLedger.create({
            data: {
              organizationId,
              packageContractId: appt.packageContractId,
              customerId: appt.customerId,
              appointmentId: appt.id,
              entryType: 'SESSION_RELEASED',
              sessionsDelta: 0,
              reservedDelta: -1,
              recognizedAmountPaise: 0n,
              note: `Cancelled by ${dto.cancelledBy}: ${dto.reason.trim()}`,
              idempotencyKey: `pt-cancel:${appt.id}`,
              actorUserId,
            },
          });
        }
      }

      await tx.trainingAppointment.update({
        where: { id: appt.id },
        data: {
          status:
            dto.cancelledBy === 'MEMBER'
              ? 'CANCELLED_BY_MEMBER'
              : 'CANCELLED_BY_TRAINER',
          cancelledAt: new Date(),
          cancellationReason: dto.reason.trim(),
        },
      });
      await cancelObsoleteSourceCommJobsTx(
        tx,
        organizationId,
        'PT_APPOINTMENT',
        appt.id,
        'PT appointment cancelled cleanly.',
      );
    });

    return this.getAppointmentById(organizationId, appointmentId);
  }

  async rescheduleAppointment(
    organizationId: string,
    actorUserId: string,
    appointmentId: string,
    dto: ReschedulePtAppointmentDto,
  ) {
    const startAt = new Date(dto.scheduledStartIso);
    const endAt = new Date(dto.scheduledEndIso);
    if (Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime()) || endAt <= startAt) {
      throw new BadRequestException('Invalid reschedule window.');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "TrainingAppointment" WHERE id = ${appointmentId} FOR UPDATE`;
      const appt = await tx.trainingAppointment.findFirst({
        where: { id: appointmentId, organizationId },
      });
      if (!appt) throw new NotFoundException('Appointment not found.');
      if (appt.status !== 'SCHEDULED') {
        throw new ConflictException('Only SCHEDULED appointments can be rescheduled.');
      }

      const overlap = await tx.trainingAppointment.findFirst({
        where: {
          id: { not: appt.id },
          organizationId,
          trainerUserId: appt.trainerUserId,
          status: { in: ['SCHEDULED', 'CONFIRMED', 'CHECKED_IN'] },
          scheduledStartAt: { lt: endAt },
          scheduledEndAt: { gt: startAt },
        },
      });
      if (overlap) {
        throw new ConflictException('Trainer has an overlapping session at requested time.');
      }

      await tx.trainingAppointment.update({
        where: { id: appt.id },
        data: {
          scheduledStartAt: startAt,
          scheduledEndAt: endAt,
          notes: dto.reason
            ? `${appt.notes ? appt.notes + ' | ' : ''}Rescheduled: ${dto.reason}`
            : appt.notes,
        },
      });
      await cancelObsoleteSourceCommJobsTx(
        tx,
        organizationId,
        'PT_APPOINTMENT',
        appt.id,
        'PT appointment rescheduled cleanly.',
      );
    });

    await this.auditService.record({
      organizationId,
      actorUserId,
      action: 'PT_APPOINTMENT_RESCHEDULED',
      resourceType: 'TRAINING_APPOINTMENT',
      resourceId: appointmentId,
    });
    return this.getAppointmentById(organizationId, appointmentId);
  }

  async getPtContractLedger(organizationId: string, contractId: string) {
    const c = await this.prisma.trainingPackageContract.findFirst({
      where: { id: contractId, organizationId },
      include: {
        organization: true,
        branch: { select: { id: true, code: true, name: true } },
        customer: { select: { id: true, customerCode: true, fullName: true } },
        assignedTrainer: { select: { id: true, name: true } },
        ledgerEntries: { orderBy: { createdAt: 'desc' } },
      },
    });
    if (!c) throw new NotFoundException('PT package contract not found.');

    const bal = await this.prisma.$transaction((tx) =>
      this.computeLedgerBalancesTx(tx, c.id),
    );
    const cur = c.organization.baseCurrency;
    const exp = c.organization.currencyExponent;
    const remainingDeferredPaise = c.taxExcludedBasePaise - bal.recognizedPaise;

    return {
      id: c.id,
      contractNumber: c.contractNumber,
      packageName: c.packageNameSnapshot,
      status: c.status,
      totalSessions: c.totalSessions,
      remainingTotalSessions: bal.remainingTotal,
      reservedSessions: bal.reserved,
      availableSessions: bal.available,
      completedSessions: bal.completedCount,
      startDate: formatDateIso(c.startDate),
      expiryDate: formatDateIso(c.expiryDate),
      invoiceId: c.invoiceId,
      price: toMoney(c.priceSnapshotPaise, cur, exp),
      taxExcludedBase: toMoney(c.taxExcludedBasePaise, cur, exp),
      recognizedRevenue: toMoney(bal.recognizedPaise, cur, exp),
      remainingDeferredLiability: toMoney(
        remainingDeferredPaise > 0n ? remainingDeferredPaise : 0n,
        cur,
        exp,
      ),
      branch: c.branch,
      customer: c.customer,
      assignedTrainer: c.assignedTrainer,
      ledgerEntries: c.ledgerEntries.map((e) => ({
        id: e.id,
        entryType: e.entryType,
        sessionsDelta: e.sessionsDelta,
        reservedDelta: e.reservedDelta,
        recognizedAmount: toMoney(e.recognizedAmountPaise, cur, exp),
        journalEntryId: e.journalEntryId,
        appointmentId: e.appointmentId,
        note: e.note,
        createdAt: e.createdAt.toISOString(),
      })),
    };
  }

  async listPtContractsAndSchedule(
    organizationId: string,
    actorUserId: string,
    filters: { branchId?: string; trainerUserId?: string },
    ownerCtx?: OwnerResolvedContext,
  ) {
    const branchId = ownerCtx
      ? resolveEffectiveBranchFilter(ownerCtx, filters.branchId, true)
      : filters.branchId;

    const isStrictTrainer =
      ownerCtx &&
      ownerCtx.roles.includes('TRAINER') &&
      !ownerCtx.roles.includes('OWNER') &&
      !ownerCtx.roles.includes('BRANCH_MANAGER') &&
      !ownerCtx.roles.includes('SALES_RECEPTION') &&
      !ownerCtx.roles.includes('ACCOUNTANT');

    const trainerFilter = isStrictTrainer
      ? actorUserId
      : filters.trainerUserId;

    const [contracts, appointments] = await Promise.all([
      this.prisma.trainingPackageContract.findMany({
        where: {
          organizationId,
          ...(branchId ? { branchId } : {}),
          ...(trainerFilter ? { assignedTrainerUserId: trainerFilter } : {}),
        },
        include: {
          organization: true,
          customer: { select: { id: true, customerCode: true, fullName: true } },
          assignedTrainer: { select: { id: true, name: true } },
          branch: { select: { id: true, code: true, name: true } },
          ledgerEntries: true,
        },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
      this.prisma.trainingAppointment.findMany({
        where: {
          organizationId,
          ...(branchId ? { branchId } : {}),
          ...(trainerFilter ? { trainerUserId: trainerFilter } : {}),
        },
        include: {
          customer: { select: { id: true, customerCode: true, fullName: true } },
          trainer: { select: { id: true, name: true } },
          branch: { select: { id: true, code: true, name: true } },
          packageContract: { select: { id: true, contractNumber: true, packageNameSnapshot: true } },
        },
        orderBy: { scheduledStartAt: 'asc' },
        take: 150,
      }),
    ]);

    return {
      packageContracts: contracts.map((c) => {
        let remaining = 0;
        let reserved = 0;
        let recognized = 0n;
        for (const l of c.ledgerEntries) {
          remaining += l.sessionsDelta;
          reserved += l.reservedDelta;
          recognized += l.recognizedAmountPaise;
        }
        return {
          id: c.id,
          contractNumber: c.contractNumber,
          packageName: c.packageNameSnapshot,
          status: c.status,
          totalSessions: c.totalSessions,
          remainingSessions: remaining,
          reservedSessions: reserved,
          availableSessions: remaining - reserved,
          startDate: formatDateIso(c.startDate),
          expiryDate: formatDateIso(c.expiryDate),
          recognizedRevenue: isStrictTrainer
            ? null
            : toMoney(recognized, c.organization.baseCurrency, c.organization.currencyExponent),
          customer: c.customer,
          assignedTrainer: c.assignedTrainer,
          branch: c.branch,
        };
      }),
      appointments: appointments.map((a) => ({
        id: a.id,
        status: a.status,
        scheduledStartAt: a.scheduledStartAt.toISOString(),
        scheduledEndAt: a.scheduledEndAt.toISOString(),
        chargeNoShow: a.chargeNoShow,
        notes: a.notes,
        customer: a.customer,
        trainer: a.trainer,
        branch: a.branch,
        packageContract: a.packageContract,
      })),
    };
  }

  private async getAppointmentById(organizationId: string, appointmentId: string) {
    const a = await this.prisma.trainingAppointment.findFirstOrThrow({
      where: { id: appointmentId, organizationId },
      include: {
        customer: { select: { id: true, customerCode: true, fullName: true } },
        trainer: { select: { id: true, name: true } },
        branch: { select: { id: true, code: true, name: true } },
        packageContract: { select: { id: true, contractNumber: true, packageNameSnapshot: true } },
      },
    });
    return {
      id: a.id,
      status: a.status,
      scheduledStartAt: a.scheduledStartAt.toISOString(),
      scheduledEndAt: a.scheduledEndAt.toISOString(),
      chargeNoShow: a.chargeNoShow,
      notes: a.notes,
      customer: a.customer,
      trainer: a.trainer,
      branch: a.branch,
      packageContract: a.packageContract,
    };
  }
}
