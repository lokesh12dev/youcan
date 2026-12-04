import * as crypto from 'crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AccessDecision,
  JournalSourceType,
  MembershipContractStatus,
  MembershipEventType,
  Prisma,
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
  addMonthsMinusOneDayUtc,
  allocateOperationalNumberTx,
  assertBranchInEntityTx,
  diffCalendarDaysUtc,
  formatDateIso,
  parseIsoDateStrict,
  resolveEffectiveBranchFilter,
  toMoney,
} from '../finance/finance.helpers';
import { OwnerResolvedContext } from '../rbac/owner-rbac.decorator';
import {
  AddBeneficiaryDto,
  CancelMembershipDto,
  CreateMembershipInvitationDto,
  ExtendMembershipDto,
  FreezeMembershipDto,
  PlanChangeDto,
  ReactivateMembershipDto,
  RenewMembershipDto,
  SuspendMembershipDto,
  UnfreezeMembershipDto,
  UpdateMembershipPlanVersionDto,
  UpsertPlanBranchOverrideDto,
} from './phase4.dto';

export interface CentralizedAccessEvaluation {
  decision: AccessDecision;
  reasonCode: string;
  reasonDetail: string;
  matchedContractId: string | null;
  matchedContractNumber: string | null;
  matchedRole: 'PRIMARY' | 'BENEFICIARY' | null;
  inGracePeriod: boolean;
  expiryDate: string | null;
}

@Injectable()
export class MembershipAccessService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly setupService: AccountingSetupService,
    private readonly postingService: AccountingPostingService,
    private readonly billingService: BillingService,
    private readonly auditService: OwnerAuditService,
  ) {}

  /**
   * Authoritative centralized access evaluator (check-in, member portal, access badges).
   * Checks primary contracts AND active family/corporate beneficiary seats, plus grace period.
   */
  async evaluateCustomerAccessTx(
    tx: Prisma.TransactionClient,
    params: {
      organizationId: string;
      customerId: string;
      branchId?: string;
      asOfDate?: Date;
    },
  ): Promise<CentralizedAccessEvaluation> {
    const asOfDate = parseIsoDateStrict(
      formatDateIso(params.asOfDate ?? new Date()),
    );

    const [ownedContracts, beneficiaryRows] = await Promise.all([
      tx.membershipContract.findMany({
        where: {
          organizationId: params.organizationId,
          customerId: params.customerId,
        },
        include: {
          plan: {
            include: {
              branchConfigs: true,
            },
          },
        },
        orderBy: [{ endDate: 'desc' }, { createdAt: 'desc' }],
      }),
      tx.membershipBeneficiary.findMany({
        where: {
          organizationId: params.organizationId,
          customerId: params.customerId,
          status: 'ACTIVE',
        },
        include: {
          contract: {
            include: {
              plan: {
                include: {
                  branchConfigs: true,
                },
              },
            },
          },
        },
      }),
    ]);

    const isEligibleAtBranch = (
      contract: (typeof ownedContracts)[number],
    ): boolean => {
      if (!params.branchId) return true;
      const cfgs = contract.plan?.branchConfigs ?? [];
      if (cfgs.length === 0) return true;
      return cfgs.some((bc) => bc.branchId === params.branchId && bc.isEnabled);
    };

    const candidates: Array<{
      role: 'PRIMARY' | 'BENEFICIARY';
      c: (typeof ownedContracts)[number];
    }> = [
      ...ownedContracts.map((c) => ({ role: 'PRIMARY' as const, c })),
      ...beneficiaryRows
        .filter((b) => !ownedContracts.some((o) => o.id === b.contractId))
        .map((b) => ({ role: 'BENEFICIARY' as const, c: b.contract })),
    ];

    if (candidates.length === 0) {
      return {
        decision: 'DENIED',
        reasonCode: 'NO_MEMBERSHIP',
        reasonDetail: 'Member has no membership contract or group beneficiary seat.',
        matchedContractId: null,
        matchedContractNumber: null,
        matchedRole: null,
        inGracePeriod: false,
        expiryDate: null,
      };
    }

    let branchMismatchCandidate: (typeof candidates)[number] | null = null;

    // Priority 1: ACTIVE inside validity window
    for (const item of candidates) {
      const { c, role } = item;
      if (c.status === 'ACTIVE') {
        const withinDates = asOfDate >= c.startDate && asOfDate <= c.endDate;
        const graceEnd =
          c.gracePeriodDaysSnapshot > 0
            ? addDaysUtc(c.endDate, c.gracePeriodDaysSnapshot)
            : c.endDate;
        const withinGrace =
          c.gracePeriodDaysSnapshot > 0 &&
          asOfDate > c.endDate &&
          asOfDate <= graceEnd;
        if ((withinDates || withinGrace) && !isEligibleAtBranch(c)) {
          branchMismatchCandidate = branchMismatchCandidate ?? item;
          continue;
        }
        if (withinDates) {
          return {
            decision: 'ALLOWED',
            reasonCode: 'ACTIVE',
            reasonDetail: `Active membership ${c.contractNumber} valid through ${formatDateIso(c.endDate)}.`,
            matchedContractId: c.id,
            matchedContractNumber: c.contractNumber,
            matchedRole: role,
            inGracePeriod: false,
            expiryDate: formatDateIso(c.endDate),
          };
        }
        // Grace period window check
        if (withinGrace) {
          return {
            decision: 'ALLOWED',
            reasonCode: 'GRACE_PERIOD',
            reasonDetail: `Active inside ${c.gracePeriodDaysSnapshot}-day grace period (term ended ${formatDateIso(c.endDate)}).`,
            matchedContractId: c.id,
            matchedContractNumber: c.contractNumber,
            matchedRole: role,
            inGracePeriod: true,
            expiryDate: formatDateIso(c.endDate),
          };
        }
      }
    }

    if (branchMismatchCandidate) {
      const c = branchMismatchCandidate.c;
      return {
        decision: 'DENIED',
        reasonCode: 'BRANCH_NOT_ELIGIBLE',
        reasonDetail: `Membership ${c.contractNumber} is not enabled for the requested branch.`,
        matchedContractId: c.id,
        matchedContractNumber: c.contractNumber,
        matchedRole: branchMismatchCandidate.role,
        inGracePeriod: false,
        expiryDate: formatDateIso(c.endDate),
      };
    }

    // Priority 2: Explicit refusal reasons in operational precedence
    const frozen = candidates.find((i) => i.c.status === 'FROZEN');
    if (frozen) {
      return {
        decision: 'DENIED',
        reasonCode: 'FROZEN',
        reasonDetail: `Membership ${frozen.c.contractNumber} is currently FROZEN.`,
        matchedContractId: frozen.c.id,
        matchedContractNumber: frozen.c.contractNumber,
        matchedRole: frozen.role,
        inGracePeriod: false,
        expiryDate: formatDateIso(frozen.c.endDate),
      };
    }

    const suspended = candidates.find((i) => i.c.status === 'SUSPENDED');
    if (suspended) {
      return {
        decision: 'DENIED',
        reasonCode: 'SUSPENDED',
        reasonDetail: `Membership ${suspended.c.contractNumber} is SUSPENDED: ${suspended.c.suspensionReason || 'Administrative hold'}.`,
        matchedContractId: suspended.c.id,
        matchedContractNumber: suspended.c.contractNumber,
        matchedRole: suspended.role,
        inGracePeriod: false,
        expiryDate: formatDateIso(suspended.c.endDate),
      };
    }

    const pendingPay = candidates.find(
      (i) =>
        i.c.status === 'PENDING_PAYMENT' || i.c.status === 'PENDING_ACTIVATION',
    );
    if (pendingPay) {
      return {
        decision: 'DENIED',
        reasonCode: pendingPay.c.status,
        reasonDetail: `Membership ${pendingPay.c.contractNumber} requires payment settlement (${pendingPay.c.paymentStatusSnapshot}).`,
        matchedContractId: pendingPay.c.id,
        matchedContractNumber: pendingPay.c.contractNumber,
        matchedRole: pendingPay.role,
        inGracePeriod: false,
        expiryDate: formatDateIso(pendingPay.c.endDate),
      };
    }

    const cancelled = candidates.find((i) => i.c.status === 'CANCELLED');
    if (cancelled && candidates.every((i) => i.c.status === 'CANCELLED')) {
      return {
        decision: 'DENIED',
        reasonCode: 'CANCELLED',
        reasonDetail: `Membership ${cancelled.c.contractNumber} is CANCELLED.`,
        matchedContractId: cancelled.c.id,
        matchedContractNumber: cancelled.c.contractNumber,
        matchedRole: cancelled.role,
        inGracePeriod: false,
        expiryDate: formatDateIso(cancelled.c.endDate),
      };
    }

    const latest = candidates[0];
    return {
      decision: 'DENIED',
      reasonCode: 'EXPIRED',
      reasonDetail: `Membership ${latest.c.contractNumber} expired on ${formatDateIso(latest.c.endDate)}.`,
      matchedContractId: latest.c.id,
      matchedContractNumber: latest.c.contractNumber,
      matchedRole: latest.role,
      inGracePeriod: false,
      expiryDate: formatDateIso(latest.c.endDate),
    };
  }

  /**
   * Updates plan terms safely by minting a new immutable MembershipPlanVersion;
   * existing contracts retain their snapshot prices, durations & rules.
   */
  async updatePlanVersion(
    organizationId: string,
    actorUserId: string,
    planId: string,
    dto: UpdateMembershipPlanVersionDto,
  ) {
    const plan = await this.prisma.membershipPlan.findFirst({
      where: { id: planId, organizationId },
    });
    if (!plan) throw new NotFoundException('Membership plan not found.');

    const nextVersion = plan.currentVersion + 1;
    const pricePaise =
      dto.pricePaiseStr !== undefined
        ? MoneyHelper.parseMinorUnitsInput(dto.pricePaiseStr)
        : plan.pricePaise;
    const regFeePaise =
      dto.registrationFeePaiseStr !== undefined
        ? MoneyHelper.parseMinorUnitsInput(dto.registrationFeePaiseStr)
        : plan.registrationFeePaise;
    const freezeFeePaise =
      dto.defaultFreezeFeePaiseStr !== undefined
        ? MoneyHelper.parseMinorUnitsInput(dto.defaultFreezeFeePaiseStr)
        : plan.defaultFreezeFeePaise;

    const updated = await this.prisma.$transaction(async (tx) => {
      const p = await tx.membershipPlan.update({
        where: { id: plan.id },
        data: {
          currentVersion: nextVersion,
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.durationDays !== undefined
            ? { durationDays: dto.durationDays }
            : {}),
          ...(dto.durationMonths !== undefined
            ? { durationMonths: dto.durationMonths }
            : {}),
          pricePaise,
          registrationFeePaise: regFeePaise,
          ...(dto.recognitionPolicy !== undefined
            ? { recognitionPolicy: dto.recognitionPolicy }
            : {}),
          ...(dto.allowPartialActivation !== undefined
            ? { allowPartialActivation: dto.allowPartialActivation }
            : {}),
          ...(dto.freezeAllowed !== undefined
            ? { freezeAllowed: dto.freezeAllowed }
            : {}),
          ...(dto.maxFreezeDaysPerTerm !== undefined
            ? { maxFreezeDaysPerTerm: dto.maxFreezeDaysPerTerm }
            : {}),
          ...(dto.minFreezeDays !== undefined
            ? { minFreezeDays: dto.minFreezeDays }
            : {}),
          defaultFreezeFeePaise: freezeFeePaise,
          ...(dto.gracePeriodDays !== undefined
            ? { gracePeriodDays: dto.gracePeriodDays }
            : {}),
          ...(dto.beneficiaryLimit !== undefined
            ? { beneficiaryLimit: dto.beneficiaryLimit }
            : {}),
        },
        include: {
          versions: { orderBy: { versionNumber: 'desc' } },
          branchConfigs: { include: { branch: { select: { id: true, code: true, name: true } } } },
        },
      });

      await tx.membershipPlanVersion.create({
        data: {
          organizationId,
          planId: p.id,
          versionNumber: nextVersion,
          name: p.name,
          durationDays: p.durationDays,
          durationMonths: p.durationMonths,
          pricePaise: p.pricePaise,
          registrationFeePaise: p.registrationFeePaise,
          recognitionPolicy: p.recognitionPolicy,
          allowPartialActivation: p.allowPartialActivation,
          freezeAllowed: p.freezeAllowed,
          maxFreezeDaysPerTerm: p.maxFreezeDaysPerTerm,
          minFreezeDays: p.minFreezeDays,
          defaultFreezeFeePaise: p.defaultFreezeFeePaise,
          gracePeriodDays: p.gracePeriodDays,
          defaultCheckinCooldownMinutes: p.defaultCheckinCooldownMinutes,
          beneficiaryLimit: p.beneficiaryLimit,
          changeSummary: dto.changeSummary?.trim() || `Plan updated to v${nextVersion}`,
          createdByUserId: actorUserId,
        },
      });

      return tx.membershipPlan.findUniqueOrThrow({
        where: { id: p.id },
        include: {
          versions: { orderBy: { versionNumber: 'desc' } },
          branchConfigs: { include: { branch: { select: { id: true, code: true, name: true } } } },
        },
      });
    });

    await this.auditService.record({
      organizationId,
      branchId: plan.branchId ?? undefined,
      actorUserId,
      action: 'MEMBERSHIP_PLAN_VERSION_CREATED',
      resourceType: 'MEMBERSHIP_PLAN',
      resourceId: plan.id,
      metadata: {
        versionNumber: nextVersion,
        pricePaiseStr: pricePaise.toString(),
      },
    });

    const org = await this.prisma.organization.findUniqueOrThrow({
      where: { id: organizationId },
    });
    return {
      id: updated.id,
      code: updated.code,
      name: updated.name,
      currentVersion: updated.currentVersion,
      price: toMoney(updated.pricePaise, org.baseCurrency, org.currencyExponent),
      versions: updated.versions.map((v) => ({
        versionNumber: v.versionNumber,
        name: v.name,
        durationDays: v.durationDays,
        price: toMoney(v.pricePaise, org.baseCurrency, org.currencyExponent),
        changeSummary: v.changeSummary,
        createdAt: v.createdAt.toISOString(),
      })),
      branchOverrides: updated.branchConfigs.map((bc) => ({
        branch: bc.branch,
        isEnabled: bc.isEnabled,
        priceOverride: bc.priceOverridePaise
          ? toMoney(bc.priceOverridePaise, org.baseCurrency, org.currencyExponent)
          : null,
      })),
    };
  }

  async upsertPlanBranchOverride(
    organizationId: string,
    actorUserId: string,
    planId: string,
    dto: UpsertPlanBranchOverrideDto,
  ) {
    const plan = await this.prisma.membershipPlan.findFirst({
      where: { id: planId, organizationId },
    });
    if (!plan) throw new NotFoundException('Membership plan not found.');

    await this.prisma.$transaction((tx) =>
      assertBranchInEntityTx(tx, organizationId, plan.legalEntityId, dto.branchId),
    );

    const overridePaise =
      dto.priceOverridePaiseStr !== undefined && dto.priceOverridePaiseStr !== null
        ? MoneyHelper.parseMinorUnitsInput(dto.priceOverridePaiseStr)
        : null;

    const saved = await this.prisma.membershipPlanBranch.upsert({
      where: {
        planId_branchId: { planId: plan.id, branchId: dto.branchId },
      },
      create: {
        organizationId,
        planId: plan.id,
        branchId: dto.branchId,
        priceOverridePaise: overridePaise,
        isEnabled: dto.isEnabled ?? true,
      },
      update: {
        ...(dto.priceOverridePaiseStr !== undefined
          ? { priceOverridePaise: overridePaise }
          : {}),
        ...(dto.isEnabled !== undefined ? { isEnabled: dto.isEnabled } : {}),
      },
      include: { branch: { select: { id: true, code: true, name: true } } },
    });

    await this.auditService.record({
      organizationId,
      branchId: dto.branchId,
      actorUserId,
      action: 'MEMBERSHIP_PLAN_BRANCH_OVERRIDE_UPDATED',
      resourceType: 'MEMBERSHIP_PLAN',
      resourceId: plan.id,
      metadata: {
        branchId: dto.branchId,
        isEnabled: saved.isEnabled,
        priceOverridePaiseStr: saved.priceOverridePaise?.toString() ?? null,
      },
    });

    return saved;
  }

  async listPlanVersionsAndOverrides(organizationId: string, planId: string) {
    const plan = await this.prisma.membershipPlan.findFirst({
      where: { id: planId, organizationId },
      include: {
        organization: true,
        versions: { orderBy: { versionNumber: 'desc' } },
        branchConfigs: {
          include: { branch: { select: { id: true, code: true, name: true } } },
        },
      },
    });
    if (!plan) throw new NotFoundException('Membership plan not found.');
    const cur = plan.organization.baseCurrency;
    const exp = plan.organization.currencyExponent;
    return {
      planId: plan.id,
      code: plan.code,
      name: plan.name,
      currentVersion: plan.currentVersion,
      versions: plan.versions.map((v) => ({
        versionNumber: v.versionNumber,
        name: v.name,
        durationDays: v.durationDays,
        durationMonths: v.durationMonths,
        price: toMoney(v.pricePaise, cur, exp),
        registrationFee: toMoney(v.registrationFeePaise, cur, exp),
        freezeAllowed: v.freezeAllowed,
        maxFreezeDaysPerTerm: v.maxFreezeDaysPerTerm,
        gracePeriodDays: v.gracePeriodDays,
        beneficiaryLimit: v.beneficiaryLimit,
        changeSummary: v.changeSummary,
        createdAt: v.createdAt.toISOString(),
      })),
      branchOverrides: plan.branchConfigs.map((bc) => ({
        branch: bc.branch,
        isEnabled: bc.isEnabled,
        priceOverride: bc.priceOverridePaise
          ? toMoney(bc.priceOverridePaise, cur, exp)
          : null,
      })),
    };
  }

  /**
   * Contract Renewal (EARLY / ON_EXPIRY / LATE) with idempotency and chain tracking.
   */
  async renewContract(
    organizationId: string,
    actorUserId: string,
    contractId: string,
    dto: RenewMembershipDto,
    ownerCtx?: OwnerResolvedContext,
  ) {
    if (dto.idempotencyKey) {
      const replay = await this.prisma.membershipRenewal.findUnique({
        where: {
          organizationId_idempotencyKey: {
            organizationId,
            idempotencyKey: dto.idempotencyKey,
          },
        },
      });
      if (replay) {
        return {
          idempotentReplay: true,
          renewal: {
            id: replay.id,
            previousContractId: replay.previousContractId,
            newContractId: replay.newContractId,
            renewalKind: replay.renewalKind,
            startDate: formatDateIso(replay.startDate),
            endDate: formatDateIso(replay.endDate),
            invoiceId: replay.invoiceId,
          },
          contract: await this.getContractDetail(organizationId, replay.newContractId),
        };
      }
    }

    const result = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "MembershipContract" WHERE id = ${contractId} FOR UPDATE`;
      const prev = await tx.membershipContract.findFirst({
        where: { id: contractId, organizationId },
        include: {
          customer: true,
          beneficiaries: { where: { status: 'ACTIVE' } },
        },
      });
      if (!prev) throw new NotFoundException('Membership contract not found.');
      if (ownerCtx) resolveEffectiveBranchFilter(ownerCtx, prev.branchId, false);
      if (prev.status === 'CANCELLED') {
        throw new BadRequestException('Cannot renew a CANCELLED membership contract.');
      }

      const targetPlan = await tx.membershipPlan.findFirst({
        where: {
          id: dto.planId ?? prev.planId,
          legalEntityId: prev.legalEntityId,
          isActive: true,
        },
        include: {
          taxCode: true,
          branchConfigs: { where: { branchId: prev.branchId } },
        },
      });
      if (!targetPlan) throw new NotFoundException('Target membership plan not found.');
      const brCfg = targetPlan.branchConfigs[0];
      if (brCfg && !brCfg.isEnabled) {
        throw new BadRequestException('Plan is disabled at this branch.');
      }
      const planPricePaise = brCfg?.priceOverridePaise ?? targetPlan.pricePaise;

      const todayDate = parseIsoDateStrict(formatDateIso(new Date()));
      const chainStart =
        dto.renewalKind === 'EARLY' || dto.renewalKind === 'ON_EXPIRY'
          ? prev.endDate >= todayDate
            ? addDaysUtc(prev.endDate, 1)
            : todayDate
          : dto.startDate
            ? parseIsoDateStrict(dto.startDate)
            : todayDate;

      const endDate = targetPlan.durationMonths
        ? addMonthsMinusOneDayUtc(chainStart, targetPlan.durationMonths)
        : addDaysUtc(chainStart, targetPlan.durationDays - 1);

      const contractNumber = await allocateOperationalNumberTx(
        tx,
        organizationId,
        prev.legalEntityId,
        'MEM',
        'MEM',
      );
      const initialStatus: MembershipContractStatus =
        planPricePaise === 0n ? 'ACTIVE' : 'PENDING_PAYMENT';

      const newContract = await tx.membershipContract.create({
        data: {
          organizationId,
          legalEntityId: prev.legalEntityId,
          branchId: prev.branchId,
          customerId: prev.customerId,
          planId: targetPlan.id,
          versionNumber: targetPlan.currentVersion,
          contractNumber,
          planNameSnapshot: targetPlan.name,
          planKindSnapshot: targetPlan.planKind,
          isFamilyOrCorporate:
            targetPlan.planKind === 'FAMILY' ||
            targetPlan.planKind === 'CORPORATE' ||
            targetPlan.beneficiaryLimit > 1,
          seatLimit: targetPlan.beneficiaryLimit,
          priceSnapshotPaise: planPricePaise,
          registrationFeeSnapshotPaise: 0n,
          recognitionPolicySnapshot: targetPlan.recognitionPolicy,
          allowPartialActivationSnapshot: targetPlan.allowPartialActivation,
          freezeAllowedSnapshot: targetPlan.freezeAllowed,
          maxFreezeDaysSnapshot: targetPlan.maxFreezeDaysPerTerm,
          minFreezeDaysSnapshot: targetPlan.minFreezeDays,
          defaultFreezeFeeSnapshotPaise: targetPlan.defaultFreezeFeePaise,
          gracePeriodDaysSnapshot: targetPlan.gracePeriodDays,
          startDate: chainStart,
          endDate,
          originalEndDate: endDate,
          status: initialStatus,
          activatedAt: initialStatus === 'ACTIVE' ? new Date() : null,
          paymentStatusSnapshot: planPricePaise === 0n ? 'PAID' : 'UNPAID',
          renewedFromContractId: prev.id,
          createdByUserId: actorUserId,
        },
      });

      // Carry over active beneficiaries up to new seat limit
      for (const b of prev.beneficiaries.slice(0, newContract.seatLimit)) {
        await tx.membershipBeneficiary.create({
          data: {
            organizationId,
            contractId: newContract.id,
            customerId: b.customerId,
            role: b.role,
            status: 'ACTIVE',
            addedByUserId: actorUserId,
          },
        });
      }

      let createdInvoiceId: string | null = null;
      if (planPricePaise > 0n) {
        const revCode = await this.setupService.resolvePostingAccountCodeTx(
          tx,
          organizationId,
          prev.legalEntityId,
          targetPlan.recognitionPolicy === 'IMMEDIATE'
            ? 'MEM_INVOICE_IMMEDIATE'
            : 'MEM_INVOICE_UNEARNED',
          'CREDIT',
          targetPlan.recognitionPolicy === 'IMMEDIATE' ? '4010' : '2110',
        );
        const revAcct = await tx.account.findFirst({
          where: { legalEntityId: prev.legalEntityId, code: revCode === '2110' ? '4010' : revCode },
        });
        const defer = targetPlan.recognitionPolicy !== 'IMMEDIATE';
        const defMonths = defer
          ? targetPlan.durationMonths ?? Math.max(1, Math.round(targetPlan.durationDays / 30))
          : undefined;

        const inv = await this.billingService.createInvoiceInTx(
          tx,
          organizationId,
          prev.legalEntityId,
          actorUserId,
          {
            legalEntityId: prev.legalEntityId,
            branchId: prev.branchId,
            customerId: prev.customerId,
            membershipContractId: newContract.id,
            invoiceType: 'MEMBERSHIP',
            issueDate: formatDateIso(new Date()),
            serviceStartDate: formatDateIso(chainStart),
            serviceEndDate: formatDateIso(endDate),
            dueDate: formatDateIso(chainStart),
            postImmediately: dto.postInvoiceImmediately !== false,
            notes: `Renewal (${dto.renewalKind}) from ${prev.contractNumber}`,
            lines: [
              {
                description: `${targetPlan.name} Renewal (${formatDateIso(chainStart)} to ${formatDateIso(endDate)})`,
                accountId: revAcct?.id,
                deferRevenue: defer,
                deferralMonths: defMonths,
                quantity: '1',
                unitPricePaiseStr: planPricePaise.toString(),
                taxCodeId: targetPlan.taxCodeId ?? undefined,
                taxMode: targetPlan.taxMode,
              },
            ],
          },
        );
        createdInvoiceId = inv.id;
      }

      const renewal = await tx.membershipRenewal.create({
        data: {
          organizationId,
          previousContractId: prev.id,
          newContractId: newContract.id,
          renewalKind: dto.renewalKind,
          startDate: chainStart,
          endDate,
          invoiceId: createdInvoiceId,
          idempotencyKey: dto.idempotencyKey ?? null,
          createdByUserId: actorUserId,
        },
      });
      await cancelObsoleteSourceCommJobsTx(
        tx,
        organizationId,
        'MEMBERSHIP_CONTRACT',
        prev.id,
        'Membership renewed cleanly; obsolete renewal reminders cancelled.',
      );

      await tx.membershipEvent.create({
        data: {
          organizationId,
          contractId: newContract.id,
          eventType: 'RENEWED',
          fromStatus: null,
          toStatus: initialStatus,
          effectiveDate: chainStart,
          description: `Renewed (${dto.renewalKind}) from ${prev.contractNumber} for term ${formatDateIso(chainStart)} to ${formatDateIso(endDate)}.`,
          invoiceId: createdInvoiceId,
          actorUserId,
        },
      });

      return { renewalId: renewal.id, newContractId: newContract.id };
    });

    await this.auditService.record({
      organizationId,
      actorUserId,
      action: 'MEMBERSHIP_RENEWED',
      resourceType: 'MEMBERSHIP_CONTRACT',
      resourceId: result.newContractId,
      metadata: {
        previousContractId: contractId,
        renewalKind: dto.renewalKind,
        renewalId: result.renewalId,
      },
    });

    return {
      idempotentReplay: false,
      contract: await this.getContractDetail(organizationId, result.newContractId),
    };
  }

  /**
   * Freeze an ACTIVE membership with non-overlapping date validation, fee posting, and rev-rec pausing.
   */
  async freezeContract(
    organizationId: string,
    actorUserId: string,
    contractId: string,
    dto: FreezeMembershipDto,
    ownerCtx?: OwnerResolvedContext,
  ) {
    const startDate = parseIsoDateStrict(dto.startDate);
    const plannedEndDate = parseIsoDateStrict(dto.plannedEndDate);
    if (plannedEndDate < startDate) {
      throw new BadRequestException('Freeze plannedEndDate must be >= startDate.');
    }
    const requestedDays = diffCalendarDaysUtc(startDate, plannedEndDate) + 1;

    const res = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "MembershipContract" WHERE id = ${contractId} FOR UPDATE`;
      const contract = await tx.membershipContract.findFirst({
        where: { id: contractId, organizationId },
        include: { freezes: true },
      });
      if (!contract) throw new NotFoundException('Membership contract not found.');
      if (ownerCtx) resolveEffectiveBranchFilter(ownerCtx, contract.branchId, false);
      if (contract.status !== 'ACTIVE') {
        throw new ConflictException(
          `Only ACTIVE contracts can be frozen (current status: ${contract.status}).`,
        );
      }
      if (!contract.freezeAllowedSnapshot) {
        throw new BadRequestException('Freeze is not permitted on this membership plan.');
      }
      if (requestedDays < contract.minFreezeDaysSnapshot) {
        throw new BadRequestException(
          `Minimum freeze duration is ${contract.minFreezeDaysSnapshot} days (requested ${requestedDays}).`,
        );
      }
      if (contract.totalFrozenDays + requestedDays > contract.maxFreezeDaysSnapshot) {
        throw new BadRequestException(
          `Freeze exceeds remaining allowance (${contract.maxFreezeDaysSnapshot - contract.totalFrozenDays} days left).`,
        );
      }

      const overlap = contract.freezes.find(
        (f) =>
          (f.status === 'ACTIVE' || f.status === 'REQUESTED' || f.status === 'ENDED') &&
          !(plannedEndDate < f.startDate || startDate > (f.actualEndDate ?? f.plannedEndDate)),
      );
      if (overlap) {
        throw new ConflictException('Freeze dates overlap an existing freeze record.');
      }

      const freezeFeePaise =
        dto.freezeFeePaiseStr !== undefined
          ? MoneyHelper.parseMinorUnitsInput(dto.freezeFeePaiseStr)
          : contract.defaultFreezeFeeSnapshotPaise;

      let feeInvoiceId: string | null = null;
      if (freezeFeePaise > 0n) {
        const feeAcctCode = await this.setupService.resolvePostingAccountCodeTx(
          tx,
          organizationId,
          contract.legalEntityId,
          'FREEZE_FEE_INCOME',
          'CREDIT',
          '4200',
        );
        const feeAcct = await tx.account.findFirst({
          where: { legalEntityId: contract.legalEntityId, code: feeAcctCode },
        });
        const inv = await this.billingService.createInvoiceInTx(
          tx,
          organizationId,
          contract.legalEntityId,
          actorUserId,
          {
            legalEntityId: contract.legalEntityId,
            branchId: contract.branchId,
            customerId: contract.customerId,
            membershipContractId: contract.id,
            invoiceType: 'CUSTOM_SERVICE',
            issueDate: formatDateIso(startDate),
            dueDate: formatDateIso(startDate),
            postImmediately: dto.postFeeInvoiceImmediately !== false,
            notes: `Membership freeze administration fee (${dto.startDate} to ${dto.plannedEndDate})`,
            lines: [
              {
                description: `Freeze Fee — ${contract.contractNumber}`,
                accountId: feeAcct?.id,
                deferRevenue: false,
                quantity: '1',
                unitPricePaiseStr: freezeFeePaise.toString(),
              },
            ],
          },
        );
        feeInvoiceId = inv.id;
      }

      const pauseRevRec = dto.pauseRevenueRecognition ?? true;
      if (pauseRevRec) {
        const linkedInvoices = await tx.invoice.findMany({
          where: { membershipContractId: contract.id, status: 'POSTED' },
          select: { id: true },
        });
        if (linkedInvoices.length > 0) {
          const scheds = await tx.revenueRecognitionSchedule.findMany({
            where: {
              invoiceId: { in: linkedInvoices.map((i) => i.id) },
              status: 'ACTIVE',
            },
            select: { id: true },
          });
          if (scheds.length > 0) {
            await tx.revenueRecognitionInstallment.updateMany({
              where: {
                scheduleId: { in: scheds.map((s) => s.id) },
                status: 'PENDING',
                recognitionDate: { gte: startDate },
              },
              data: { status: 'PAUSED' },
            });
          }
        }
      }

      const freeze = await tx.membershipFreeze.create({
        data: {
          organizationId,
          contractId: contract.id,
          status: 'ACTIVE',
          startDate,
          plannedEndDate,
          freezeFeePaise,
          pauseRevenueRecognition: pauseRevRec,
          feeInvoiceId,
          reason: dto.reason.trim(),
          approvedByUserId: actorUserId,
        },
      });

      await tx.membershipContract.update({
        where: { id: contract.id },
        data: { status: 'FROZEN', frozenAt: new Date() },
      });

      await tx.membershipEvent.create({
        data: {
          organizationId,
          contractId: contract.id,
          eventType: 'FROZEN',
          fromStatus: 'ACTIVE',
          toStatus: 'FROZEN',
          effectiveDate: startDate,
          description: `Membership frozen from ${dto.startDate} to ${dto.plannedEndDate} (${requestedDays} days). Revenue paused: ${pauseRevRec}.`,
          invoiceId: feeInvoiceId,
          actorUserId,
        },
      });

      return freeze;
    });

    await this.auditService.record({
      organizationId,
      actorUserId,
      action: 'MEMBERSHIP_FROZEN',
      resourceType: 'MEMBERSHIP_FREEZE',
      resourceId: res.id,
      metadata: {
        contractId,
        startDate: dto.startDate,
        plannedEndDate: dto.plannedEndDate,
        pauseRevenueRecognition: res.pauseRevenueRecognition,
      },
    });

    return {
      freeze: {
        id: res.id,
        contractId: res.contractId,
        status: res.status,
        startDate: formatDateIso(res.startDate),
        plannedEndDate: formatDateIso(res.plannedEndDate),
        pauseRevenueRecognition: res.pauseRevenueRecognition,
        freezeFeePaiseStr: res.freezeFeePaise.toString(),
        feeInvoiceId: res.feeInvoiceId,
        reason: res.reason,
        requestedByCustomer: res.requestedByCustomer,
      },
      contract: await this.getContractDetail(organizationId, contractId),
    };
  }

  /**
   * Ends an active freeze ONCE, shifts contract endDate & paused rev-rec schedules safely,
   * and prevents double-extension on repeated calls.
   */
  async unfreezeContract(
    organizationId: string,
    actorUserId: string,
    contractId: string,
    dto: UnfreezeMembershipDto,
    ownerCtx?: OwnerResolvedContext,
  ) {
    const actualEndDate = parseIsoDateStrict(dto.actualEndDate);

    const freezeResult = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "MembershipContract" WHERE id = ${contractId} FOR UPDATE`;
      const contract = await tx.membershipContract.findFirst({
        where: { id: contractId, organizationId },
      });
      if (!contract) throw new NotFoundException('Membership contract not found.');
      if (ownerCtx) resolveEffectiveBranchFilter(ownerCtx, contract.branchId, false);
      if (contract.status !== 'FROZEN') {
        throw new ConflictException(
          `Contract is not currently FROZEN (status: ${contract.status}).`,
        );
      }

      const activeFreeze = await tx.membershipFreeze.findFirst({
        where: { contractId: contract.id, status: 'ACTIVE' },
        orderBy: { startDate: 'desc' },
      });
      if (!activeFreeze) {
        throw new ConflictException('No ACTIVE freeze window found to end.');
      }
      if (actualEndDate < activeFreeze.startDate) {
        throw new BadRequestException('Unfreeze date cannot precede freeze startDate.');
      }

      const actualDays = Math.max(
        1,
        diffCalendarDaysUtc(activeFreeze.startDate, actualEndDate) + 1,
      );
      const nextEndDate = addDaysUtc(contract.endDate, actualDays);

      await tx.membershipFreeze.update({
        where: { id: activeFreeze.id },
        data: {
          status: 'ENDED',
          actualEndDate,
          frozenDaysCalculated: actualDays,
          extendedDaysApplied: actualDays,
        },
      });

      if (activeFreeze.pauseRevenueRecognition) {
        const linkedInvoices = await tx.invoice.findMany({
          where: { membershipContractId: contract.id, status: 'POSTED' },
          select: { id: true },
        });
        if (linkedInvoices.length > 0) {
          const pausedInst = await tx.revenueRecognitionInstallment.findMany({
            where: {
              status: 'PAUSED',
              schedule: { invoiceId: { in: linkedInvoices.map((i) => i.id) } },
            },
          });
          for (const inst of pausedInst) {
            await tx.revenueRecognitionInstallment.update({
              where: { id: inst.id },
              data: {
                status: 'PENDING',
                recognitionDate: addDaysUtc(inst.recognitionDate, actualDays),
              },
            });
          }
          await tx.revenueRecognitionSchedule.updateMany({
            where: { invoiceId: { in: linkedInvoices.map((i) => i.id) }, status: 'ACTIVE' },
            data: { endDate: nextEndDate },
          });
        }
      }

      await tx.membershipContract.update({
        where: { id: contract.id },
        data: {
          status: 'ACTIVE',
          endDate: nextEndDate,
          totalFrozenDays: contract.totalFrozenDays + actualDays,
          totalExtendedDays: contract.totalExtendedDays + actualDays,
        },
      });

      await tx.membershipEvent.create({
        data: {
          organizationId,
          contractId: contract.id,
          eventType: 'UNFROZEN',
          fromStatus: 'FROZEN',
          toStatus: 'ACTIVE',
          effectiveDate: actualEndDate,
          description: `Freeze ended on ${dto.actualEndDate}; added ${actualDays} frozen days to endDate (new expiry: ${formatDateIso(nextEndDate)}). ${dto.note ?? ''}`.trim(),
          actorUserId,
        },
      });

      return { freezeId: activeFreeze.id, actualDays, nextEndDate };
    });

    await this.auditService.record({
      organizationId,
      actorUserId,
      action: 'MEMBERSHIP_UNFROZEN',
      resourceType: 'MEMBERSHIP_FREEZE',
      resourceId: freezeResult.freezeId,
      metadata: {
        contractId,
        actualDays: freezeResult.actualDays,
        newEndDate: formatDateIso(freezeResult.nextEndDate),
      },
    });

    return {
      unfrozenDaysApplied: freezeResult.actualDays,
      contract: await this.getContractDetail(organizationId, contractId),
    };
  }

  /**
   * Approve a member-requested freeze window.
   */
  async approveFreezeRequest(
    organizationId: string,
    actorUserId: string,
    freezeId: string,
    ownerCtx?: OwnerResolvedContext,
  ) {
    const reqFreeze = await this.prisma.membershipFreeze.findFirst({
      where: { id: freezeId, organizationId },
    });
    if (!reqFreeze) throw new NotFoundException('Freeze request not found.');
    if (reqFreeze.status !== 'REQUESTED') {
      throw new ConflictException(`Freeze is ${reqFreeze.status}, not REQUESTED.`);
    }

    await this.prisma.membershipFreeze.update({
      where: { id: reqFreeze.id },
      data: { status: 'CANCELLED' },
    });

    return this.freezeContract(
      organizationId,
      actorUserId,
      reqFreeze.contractId,
      {
        startDate: formatDateIso(reqFreeze.startDate),
        plannedEndDate: formatDateIso(reqFreeze.plannedEndDate),
        reason: `${reqFreeze.reason} (Approved request #${reqFreeze.id})`,
        pauseRevenueRecognition: reqFreeze.pauseRevenueRecognition,
      },
      ownerCtx,
    );
  }

  /**
   * Extends membership validity (`PAID` posts invoice via PostingRule; `COMPLIMENTARY` posts ZERO GL revenue).
   */
  async extendContract(
    organizationId: string,
    actorUserId: string,
    contractId: string,
    dto: ExtendMembershipDto,
    ownerCtx?: OwnerResolvedContext,
  ) {
    const amountPaise =
      dto.extensionType === 'PAID'
        ? MoneyHelper.parseMinorUnitsInput(dto.amountPaiseStr ?? '0')
        : 0n;
    if (dto.extensionType === 'PAID' && amountPaise <= 0n) {
      throw new BadRequestException('PAID extension requires amountPaiseStr > 0.');
    }

    const res = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "MembershipContract" WHERE id = ${contractId} FOR UPDATE`;
      const contract = await tx.membershipContract.findFirst({
        where: { id: contractId, organizationId },
      });
      if (!contract) throw new NotFoundException('Membership contract not found.');
      if (ownerCtx) resolveEffectiveBranchFilter(ownerCtx, contract.branchId, false);
      if (contract.status === 'CANCELLED') {
        throw new ConflictException('Cannot extend a CANCELLED membership contract.');
      }

      const previousEndDate = contract.endDate;
      const newEndDate = addDaysUtc(previousEndDate, dto.daysAdded);

      let extInvoiceId: string | null = null;
      if (dto.extensionType === 'PAID') {
        const revCode = await this.setupService.resolvePostingAccountCodeTx(
          tx,
          organizationId,
          contract.legalEntityId,
          'MEMBERSHIP_EXTENSION_INCOME',
          'CREDIT',
          '2110',
        );
        const revAcct = await tx.account.findFirst({
          where: {
            legalEntityId: contract.legalEntityId,
            code: revCode === '2110' ? '4010' : revCode,
          },
        });
        const inv = await this.billingService.createInvoiceInTx(
          tx,
          organizationId,
          contract.legalEntityId,
          actorUserId,
          {
            legalEntityId: contract.legalEntityId,
            branchId: contract.branchId,
            customerId: contract.customerId,
            membershipContractId: contract.id,
            invoiceType: 'MEMBERSHIP',
            issueDate: formatDateIso(new Date()),
            serviceStartDate: formatDateIso(addDaysUtc(previousEndDate, 1)),
            serviceEndDate: formatDateIso(newEndDate),
            dueDate: formatDateIso(new Date()),
            postImmediately: dto.postInvoiceImmediately !== false,
            notes: `Paid Extension (+${dto.daysAdded} days): ${dto.reason}`,
            lines: [
              {
                description: `Membership Extension (+${dto.daysAdded} days) — ${contract.contractNumber}`,
                accountId: revAcct?.id,
                deferRevenue: false,
                quantity: '1',
                unitPricePaiseStr: amountPaise.toString(),
              },
            ],
          },
        );
        extInvoiceId = inv.id;
      }

      const extension = await tx.membershipExtension.create({
        data: {
          organizationId,
          contractId: contract.id,
          extensionType: dto.extensionType,
          daysAdded: dto.daysAdded,
          previousEndDate,
          newEndDate,
          amountPaise,
          invoiceId: extInvoiceId,
          reason: dto.reason.trim(),
          approvedByUserId: actorUserId,
        },
      });

      const nextStatus: MembershipContractStatus =
        contract.status === 'EXPIRED' ? 'ACTIVE' : contract.status;
      await tx.membershipContract.update({
        where: { id: contract.id },
        data: {
          endDate: newEndDate,
          status: nextStatus,
          totalExtendedDays: contract.totalExtendedDays + dto.daysAdded,
        },
      });

      await tx.membershipEvent.create({
        data: {
          organizationId,
          contractId: contract.id,
          eventType: 'EXTENDED',
          fromStatus: contract.status,
          toStatus: nextStatus,
          effectiveDate: new Date(),
          description: `${dto.extensionType} extension +${dto.daysAdded} days (${formatDateIso(previousEndDate)} -> ${formatDateIso(newEndDate)}): ${dto.reason}`,
          invoiceId: extInvoiceId,
          actorUserId,
        },
      });

      return extension;
    });

    await this.auditService.record({
      organizationId,
      actorUserId,
      action: 'MEMBERSHIP_EXTENDED',
      resourceType: 'MEMBERSHIP_EXTENSION',
      resourceId: res.id,
      metadata: {
        contractId,
        extensionType: dto.extensionType,
        daysAdded: dto.daysAdded,
        createsGlRevenue: dto.extensionType === 'PAID',
      },
    });

    return {
      extension: {
        id: res.id,
        contractId: res.contractId,
        extensionType: res.extensionType,
        daysAdded: res.daysAdded,
        previousEndDate: formatDateIso(res.previousEndDate),
        newEndDate: formatDateIso(res.newEndDate),
        amountPaiseStr: res.amountPaise.toString(),
        invoiceId: res.invoiceId,
        reason: res.reason,
      },
      contract: await this.getContractDetail(organizationId, contractId),
    };
  }

  /**
   * Calculates upgrade/downgrade financial preview WITHOUT phantom credit on unpaid balances.
   */
  async previewPlanChange(
    organizationId: string,
    contractId: string,
    dto: PlanChangeDto,
  ) {
    const { raw: _raw, ...publicPreview } = await this.computePlanChangePreviewInternal(
      organizationId,
      contractId,
      dto,
    );
    return publicPreview;
  }

  private async computePlanChangePreviewInternal(
    organizationId: string,
    contractId: string,
    dto: PlanChangeDto,
  ) {
    const effectiveDate = parseIsoDateStrict(dto.effectiveDate);
    const contract = await this.prisma.membershipContract.findFirst({
      where: { id: contractId, organizationId },
      include: {
        organization: true,
        invoices: { where: { status: { not: 'CANCELLED' } } },
      },
    });
    if (!contract) throw new NotFoundException('Membership contract not found.');
    if (contract.status !== 'ACTIVE' && contract.status !== 'FROZEN') {
      throw new ConflictException(
        `Cannot preview plan change on contract in status ${contract.status}.`,
      );
    }

    const targetPlan = await this.prisma.membershipPlan.findFirst({
      where: {
        id: dto.targetPlanId,
        legalEntityId: contract.legalEntityId,
        isActive: true,
      },
      include: {
        branchConfigs: { where: { branchId: contract.branchId } },
      },
    });
    if (!targetPlan) throw new NotFoundException('Target plan not found.');
    const brCfg = targetPlan.branchConfigs[0];
    if (brCfg && !brCfg.isEnabled) {
      throw new BadRequestException('Target plan is disabled at this branch.');
    }

    const newPlanChargePaise = brCfg?.priceOverridePaise ?? targetPlan.pricePaise;
    const totalTermDays = Math.max(
      1,
      diffCalendarDaysUtc(contract.startDate, contract.endDate) + 1,
    );
    const remainingDays = Math.max(
      0,
      diffCalendarDaysUtc(effectiveDate, contract.endDate) + 1,
    );
    const paidBasePaise = contract.invoices.reduce((a, inv) => a + inv.paidPaise, 0n);
    const proratedPaidCreditPaise =
      paidBasePaise > 0n && remainingDays > 0
        ? (paidBasePaise * BigInt(remainingDays)) / BigInt(totalTermDays)
        : 0n;
    const boundedCreditPaise =
      proratedPaidCreditPaise > paidBasePaise ? paidBasePaise : proratedPaidCreditPaise;

    const netDeltaPaise = newPlanChargePaise - boundedCreditPaise;
    const changeType =
      netDeltaPaise >= 0n ? ('UPGRADE' as const) : ('DOWNGRADE' as const);

    const cur = contract.organization.baseCurrency;
    const exp = contract.organization.currencyExponent;
    return {
      fromContractId: contract.id,
      targetPlanId: targetPlan.id,
      effectiveDate: dto.effectiveDate,
      changeType,
      totalTermDays,
      remainingDays,
      paidBase: toMoney(paidBasePaise, cur, exp),
      previousRemainingCredit: toMoney(boundedCreditPaise, cur, exp),
      newPlanCharge: toMoney(newPlanChargePaise, cur, exp),
      netDelta: toMoney(netDeltaPaise, cur, exp),
      raw: {
        previousRemainingCreditPaise: boundedCreditPaise,
        newPlanChargePaise,
        netDeltaPaise,
      },
    };
  }

  /**
   * Executes Upgrade or Downgrade atomically with delta invoice or credit note strictly bounded by paid value.
   */
  async executePlanChange(
    organizationId: string,
    actorUserId: string,
    contractId: string,
    dto: PlanChangeDto,
    ownerCtx?: OwnerResolvedContext,
  ) {
    const preview = await this.computePlanChangePreviewInternal(
      organizationId,
      contractId,
      dto,
    );
    const effectiveDate = parseIsoDateStrict(dto.effectiveDate);

    const result = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "MembershipContract" WHERE id = ${contractId} FOR UPDATE`;
      const prev = await tx.membershipContract.findFirst({
        where: { id: contractId, organizationId },
        include: {
          invoices: { where: { status: 'POSTED' }, orderBy: { issueDate: 'desc' } },
          beneficiaries: { where: { status: 'ACTIVE' } },
        },
      });
      if (!prev) throw new NotFoundException('Membership contract not found.');
      if (ownerCtx) resolveEffectiveBranchFilter(ownerCtx, prev.branchId, false);

      const targetPlan = await tx.membershipPlan.findFirstOrThrow({
        where: { id: dto.targetPlanId, legalEntityId: prev.legalEntityId },
        include: { taxCode: true },
      });
      const newEndDate = targetPlan.durationMonths
        ? addMonthsMinusOneDayUtc(effectiveDate, targetPlan.durationMonths)
        : addDaysUtc(effectiveDate, targetPlan.durationDays - 1);

      const contractNumber = await allocateOperationalNumberTx(
        tx,
        organizationId,
        prev.legalEntityId,
        'MEM',
        'MEM',
      );
      const netDelta = preview.raw.netDeltaPaise;
      const newContractStatus: MembershipContractStatus =
        netDelta > 0n ? 'PENDING_PAYMENT' : 'ACTIVE';

      const newContract = await tx.membershipContract.create({
        data: {
          organizationId,
          legalEntityId: prev.legalEntityId,
          branchId: prev.branchId,
          customerId: prev.customerId,
          planId: targetPlan.id,
          versionNumber: targetPlan.currentVersion,
          contractNumber,
          planNameSnapshot: targetPlan.name,
          planKindSnapshot: targetPlan.planKind,
          isFamilyOrCorporate:
            targetPlan.planKind === 'FAMILY' ||
            targetPlan.planKind === 'CORPORATE' ||
            targetPlan.beneficiaryLimit > 1,
          seatLimit: targetPlan.beneficiaryLimit,
          priceSnapshotPaise: preview.raw.newPlanChargePaise,
          registrationFeeSnapshotPaise: 0n,
          recognitionPolicySnapshot: targetPlan.recognitionPolicy,
          allowPartialActivationSnapshot: targetPlan.allowPartialActivation,
          freezeAllowedSnapshot: targetPlan.freezeAllowed,
          maxFreezeDaysSnapshot: targetPlan.maxFreezeDaysPerTerm,
          minFreezeDaysSnapshot: targetPlan.minFreezeDays,
          defaultFreezeFeeSnapshotPaise: targetPlan.defaultFreezeFeePaise,
          gracePeriodDaysSnapshot: targetPlan.gracePeriodDays,
          startDate: effectiveDate,
          endDate: newEndDate,
          originalEndDate: newEndDate,
          status: newContractStatus,
          activatedAt: newContractStatus === 'ACTIVE' ? new Date() : null,
          paymentStatusSnapshot: netDelta <= 0n ? 'PAID' : 'UNPAID',
          createdByUserId: actorUserId,
        },
      });

      for (const b of prev.beneficiaries.slice(0, newContract.seatLimit)) {
        await tx.membershipBeneficiary.create({
          data: {
            organizationId,
            contractId: newContract.id,
            customerId: b.customerId,
            role: b.role,
            status: 'ACTIVE',
            addedByUserId: actorUserId,
          },
        });
      }

      let invoiceId: string | null = null;
      let creditNoteId: string | null = null;
      if (netDelta > 0n) {
        const revAcct = await tx.account.findFirst({
          where: { legalEntityId: prev.legalEntityId, code: '4010' },
        });
        const inv = await this.billingService.createInvoiceInTx(
          tx,
          organizationId,
          prev.legalEntityId,
          actorUserId,
          {
            legalEntityId: prev.legalEntityId,
            branchId: prev.branchId,
            customerId: prev.customerId,
            membershipContractId: newContract.id,
            invoiceType: 'MEMBERSHIP',
            issueDate: dto.effectiveDate,
            serviceStartDate: dto.effectiveDate,
            serviceEndDate: formatDateIso(newEndDate),
            dueDate: dto.effectiveDate,
            postImmediately: dto.postFinancialAdjustmentImmediately !== false,
            notes: `Upgrade difference from ${prev.contractNumber} to ${targetPlan.name}`,
            lines: [
              {
                description: `Plan Upgrade ${targetPlan.name} (net of ${preview.previousRemainingCredit.amountDecimal} credit)`,
                accountId: revAcct?.id,
                deferRevenue: targetPlan.recognitionPolicy !== 'IMMEDIATE',
                deferralMonths:
                  targetPlan.recognitionPolicy !== 'IMMEDIATE'
                    ? targetPlan.durationMonths ?? 1
                    : undefined,
                quantity: '1',
                unitPricePaiseStr: preview.raw.newPlanChargePaise.toString(),
                discountPaiseStr: preview.raw.previousRemainingCreditPaise.toString(),
                taxCodeId: targetPlan.taxCodeId ?? undefined,
                taxMode: targetPlan.taxMode,
              },
            ],
          },
        );
        invoiceId = inv.id;
      } else if (netDelta < 0n && prev.invoices[0]) {
        const absCredit = -netDelta;
        const srcInv = prev.invoices[0];
        const maxAllowed = srcInv.grandTotalPaise - srcInv.creditedPaise;
        const cappedCredit = absCredit > maxAllowed ? maxAllowed : absCredit;
        if (cappedCredit > 0n) {
          const cn = await this.billingService.createCreditNoteInTx(
            tx,
            organizationId,
            prev.legalEntityId,
            actorUserId,
            {
              legalEntityId: prev.legalEntityId,
              branchId: prev.branchId,
              customerId: prev.customerId,
              invoiceId: srcInv.id,
              issueDate: dto.effectiveDate,
              reason: `Plan downgrade credit from ${prev.contractNumber} to ${targetPlan.name}: ${dto.reason}`,
              subtotalReversalPaiseStr: cappedCredit.toString(),
              taxReversalPaiseStr: '0',
              adjustsRecognizedRevenuePaiseStr: cappedCredit.toString(),
              postImmediately: dto.postFinancialAdjustmentImmediately !== false,
            },
          );
          creditNoteId = cn.id;
        }
      }

      // Close previous contract
      await tx.membershipContract.update({
        where: { id: prev.id },
        data: {
          status: 'CANCELLED',
          cancelledAt: new Date(),
          cancellationReason: `Replaced by ${newContract.contractNumber} (${preview.changeType})`,
          replacedByContractId: newContract.id,
        },
      });

      const planChange = await tx.membershipPlanChange.create({
        data: {
          organizationId,
          fromContractId: prev.id,
          toContractId: newContract.id,
          changeType: preview.changeType,
          effectiveDate,
          previousRemainingCreditPaise: preview.raw.previousRemainingCreditPaise,
          newPlanChargePaise: preview.raw.newPlanChargePaise,
          netDeltaPaise: netDelta,
          invoiceId,
          creditNoteId,
          reason: dto.reason.trim(),
          approvedByUserId: actorUserId,
        },
      });

      await tx.membershipEvent.createMany({
        data: [
          {
            organizationId,
            contractId: prev.id,
            eventType:
              preview.changeType === 'UPGRADE' ? 'PLAN_UPGRADED' : 'PLAN_DOWNGRADED',
            fromStatus: prev.status,
            toStatus: 'CANCELLED',
            effectiveDate,
            description: `Contract replaced via ${preview.changeType} to ${newContract.contractNumber}.`,
            invoiceId,
            creditNoteId,
            actorUserId,
          },
          {
            organizationId,
            contractId: newContract.id,
            eventType:
              preview.changeType === 'UPGRADE' ? 'PLAN_UPGRADED' : 'PLAN_DOWNGRADED',
            fromStatus: null,
            toStatus: newContractStatus,
            effectiveDate,
            description: `New contract created via ${preview.changeType} from ${prev.contractNumber}.`,
            invoiceId,
            creditNoteId,
            actorUserId,
          },
        ],
      });

      return { planChangeId: planChange.id, newContractId: newContract.id };
    });

    await this.auditService.record({
      organizationId,
      actorUserId,
      action: `MEMBERSHIP_${preview.changeType}`,
      resourceType: 'MEMBERSHIP_PLAN_CHANGE',
      resourceId: result.planChangeId,
      metadata: {
        fromContractId: contractId,
        toContractId: result.newContractId,
        netDeltaPaiseStr: preview.raw.netDeltaPaise.toString(),
      },
    });

    const { raw: _raw, ...publicPreview } = preview;
    return {
      preview: publicPreview,
      newContract: await this.getContractDetail(organizationId, result.newContractId),
    };
  }

  async suspendContract(
    organizationId: string,
    actorUserId: string,
    contractId: string,
    dto: SuspendMembershipDto,
    ownerCtx?: OwnerResolvedContext,
  ) {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "MembershipContract" WHERE id = ${contractId} FOR UPDATE`;
      const contract = await tx.membershipContract.findFirst({
        where: { id: contractId, organizationId },
      });
      if (!contract) throw new NotFoundException('Membership contract not found.');
      if (ownerCtx) resolveEffectiveBranchFilter(ownerCtx, contract.branchId, false);
      if (contract.status === 'CANCELLED' || contract.status === 'EXPIRED') {
        throw new ConflictException(`Cannot suspend contract in status ${contract.status}.`);
      }

      await tx.membershipContract.update({
        where: { id: contract.id },
        data: {
          status: 'SUSPENDED',
          suspendedAt: new Date(),
          suspensionReason: dto.reason.trim(),
        },
      });
      await tx.membershipEvent.create({
        data: {
          organizationId,
          contractId: contract.id,
          eventType: 'SUSPENDED',
          fromStatus: contract.status,
          toStatus: 'SUSPENDED',
          effectiveDate: new Date(),
          description: `Membership suspended: ${dto.reason.trim()}`,
          actorUserId,
        },
      });
    });

    await this.auditService.record({
      organizationId,
      actorUserId,
      action: 'MEMBERSHIP_SUSPENDED',
      resourceType: 'MEMBERSHIP_CONTRACT',
      resourceId: contractId,
      metadata: { reason: dto.reason.trim() },
    });

    return this.getContractDetail(organizationId, contractId);
  }

  async reactivateContract(
    organizationId: string,
    actorUserId: string,
    contractId: string,
    dto: ReactivateMembershipDto,
    ownerCtx?: OwnerResolvedContext,
  ) {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "MembershipContract" WHERE id = ${contractId} FOR UPDATE`;
      const contract = await tx.membershipContract.findFirst({
        where: { id: contractId, organizationId },
      });
      if (!contract) throw new NotFoundException('Membership contract not found.');
      if (ownerCtx) resolveEffectiveBranchFilter(ownerCtx, contract.branchId, false);
      if (contract.status !== 'SUSPENDED') {
        throw new ConflictException('Only SUSPENDED contracts can be reactivated.');
      }
      const nextStatus: MembershipContractStatus =
        contract.endDate < parseIsoDateStrict(formatDateIso(new Date()))
          ? 'EXPIRED'
          : 'ACTIVE';
      await tx.membershipContract.update({
        where: { id: contract.id },
        data: { status: nextStatus, suspensionReason: null },
      });
      await tx.membershipEvent.create({
        data: {
          organizationId,
          contractId: contract.id,
          eventType: 'REACTIVATED',
          fromStatus: 'SUSPENDED',
          toStatus: nextStatus,
          effectiveDate: new Date(),
          description: `Membership reactivated: ${dto.reason.trim()}`,
          actorUserId,
        },
      });
    });

    await this.auditService.record({
      organizationId,
      actorUserId,
      action: 'MEMBERSHIP_REACTIVATED',
      resourceType: 'MEMBERSHIP_CONTRACT',
      resourceId: contractId,
      metadata: { reason: dto.reason.trim() },
    });

    return this.getContractDetail(organizationId, contractId);
  }

  /**
   * Separates operational access termination from financial Credit Note / Refund execution.
   */
  async cancelContract(
    organizationId: string,
    actorUserId: string,
    contractId: string,
    dto: CancelMembershipDto,
    ownerCtx?: OwnerResolvedContext,
  ) {
    const cancelDate = parseIsoDateStrict(dto.cancellationDate);
    const requestedRefund = MoneyHelper.parseMinorUnitsInput(
      dto.refundAmountPaiseStr ?? '0',
    );

    const res = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "MembershipContract" WHERE id = ${contractId} FOR UPDATE`;
      const contract = await tx.membershipContract.findFirst({
        where: { id: contractId, organizationId },
        include: {
          invoices: { where: { status: 'POSTED' }, orderBy: { issueDate: 'desc' } },
          linkedGymMembership: true,
        },
      });
      if (!contract) throw new NotFoundException('Membership contract not found.');
      if (ownerCtx) resolveEffectiveBranchFilter(ownerCtx, contract.branchId, false);
      if (contract.status === 'CANCELLED') {
        throw new ConflictException('Membership contract is already CANCELLED.');
      }

      const paidTotal = contract.invoices.reduce((a, i) => a + i.paidPaise, 0n);
      if (requestedRefund > paidTotal) {
        throw new BadRequestException(
          `Refund (${requestedRefund}) cannot exceed paid cash (${paidTotal}).`,
        );
      }

      let creditNoteId: string | null = null;
      if (dto.issueCreditNote && requestedRefund > 0n && contract.invoices[0]) {
        const cn = await this.billingService.createCreditNoteInTx(
          tx,
          organizationId,
          contract.legalEntityId,
          actorUserId,
          {
            legalEntityId: contract.legalEntityId,
            branchId: contract.branchId,
            customerId: contract.customerId,
            invoiceId: contract.invoices[0].id,
            issueDate: dto.cancellationDate,
            reason: `Membership cancellation (${dto.reasonCategory}): ${dto.reasonDetail}`,
            subtotalReversalPaiseStr: requestedRefund.toString(),
            taxReversalPaiseStr: '0',
            adjustsRecognizedRevenuePaiseStr: requestedRefund.toString(),
            postImmediately: true,
          },
        );
        creditNoteId = cn.id;
      }

      const nextStatus: MembershipContractStatus =
        dto.accessAction === 'STOP_IMMEDIATE' ? 'CANCELLED' : contract.status;

      await tx.membershipContract.update({
        where: { id: contract.id },
        data: {
          status: nextStatus,
          cancelledAt: new Date(),
          cancellationReason: `${dto.reasonCategory}: ${dto.reasonDetail}`,
        },
      });

      if (dto.accessAction === 'STOP_IMMEDIATE' && contract.linkedGymMembershipId) {
        await tx.gymMembership.update({
          where: { id: contract.linkedGymMembershipId },
          data: { status: 'EXPIRED' },
        });
      }

      const forfeited = paidTotal > requestedRefund ? paidTotal - requestedRefund : 0n;
      const cancellation = await tx.membershipCancellation.create({
        data: {
          organizationId,
          contractId: contract.id,
          cancellationDate: cancelDate,
          accessAction: dto.accessAction,
          reasonCategory: dto.reasonCategory.trim(),
          reasonDetail: dto.reasonDetail.trim(),
          refundAmountPaise: requestedRefund,
          forfeitedAmountPaise: forfeited,
          creditNoteId,
          approvedByUserId: actorUserId,
        },
      });

      await tx.membershipEvent.create({
        data: {
          organizationId,
          contractId: contract.id,
          eventType: 'CANCELLED',
          fromStatus: contract.status,
          toStatus: nextStatus,
          effectiveDate: cancelDate,
          description: `Membership cancelled (${dto.accessAction} / ${dto.reasonCategory}): ${dto.reasonDetail}`,
          creditNoteId,
          actorUserId,
        },
      });

      return cancellation;
    });

    await this.auditService.record({
      organizationId,
      actorUserId,
      action: 'MEMBERSHIP_CANCELLED',
      resourceType: 'MEMBERSHIP_CANCELLATION',
      resourceId: res.id,
      metadata: {
        contractId,
        accessAction: dto.accessAction,
        refundAmountPaiseStr: requestedRefund.toString(),
      },
    });

    return {
      cancellation: {
        id: res.id,
        contractId: res.contractId,
        cancellationDate: formatDateIso(res.cancellationDate),
        accessAction: res.accessAction,
        reasonCategory: res.reasonCategory,
        reasonDetail: res.reasonDetail,
        refundAmountPaiseStr: res.refundAmountPaise.toString(),
        forfeitedAmountPaiseStr: res.forfeitedAmountPaise.toString(),
        creditNoteId: res.creditNoteId,
      },
      contract: await this.getContractDetail(organizationId, contractId),
    };
  }

  async addBeneficiary(
    organizationId: string,
    actorUserId: string,
    contractId: string,
    dto: AddBeneficiaryDto,
  ) {
    const res = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "MembershipContract" WHERE id = ${contractId} FOR UPDATE`;
      const contract = await tx.membershipContract.findFirst({
        where: { id: contractId, organizationId },
        include: { beneficiaries: { where: { status: 'ACTIVE' } } },
      });
      if (!contract) throw new NotFoundException('Membership contract not found.');
      if (contract.beneficiaries.length >= contract.seatLimit) {
        throw new ConflictException(
          `Seat limit (${contract.seatLimit}) reached on contract ${contract.contractNumber}.`,
        );
      }
      const customer = await tx.customer.findFirst({
        where: { id: dto.customerId, organizationId },
      });
      if (!customer) throw new NotFoundException('Beneficiary customer not found.');

      const ben = await tx.membershipBeneficiary.upsert({
        where: {
          contractId_customerId: { contractId: contract.id, customerId: customer.id },
        },
        create: {
          organizationId,
          contractId: contract.id,
          customerId: customer.id,
          role: dto.role ?? 'FAMILY_MEMBER',
          status: 'ACTIVE',
          addedByUserId: actorUserId,
        },
        update: {
          status: 'ACTIVE',
          removedAt: null,
        },
        include: { customer: { select: { id: true, customerCode: true, fullName: true } } },
      });

      await tx.membershipEvent.create({
        data: {
          organizationId,
          contractId: contract.id,
          eventType: 'BENEFICIARY_ADDED',
          effectiveDate: new Date(),
          description: `Added beneficiary ${customer.fullName} (${customer.customerCode})`,
          actorUserId,
        },
      });
      return ben;
    });

    await this.auditService.record({
      organizationId,
      actorUserId,
      action: 'MEMBERSHIP_BENEFICIARY_ADDED',
      resourceType: 'MEMBERSHIP_CONTRACT',
      resourceId: contractId,
      metadata: { beneficiaryCustomerId: dto.customerId },
    });

    return res;
  }

  async removeBeneficiary(
    organizationId: string,
    actorUserId: string,
    contractId: string,
    beneficiaryId: string,
  ) {
    const ben = await this.prisma.membershipBeneficiary.findFirst({
      where: { id: beneficiaryId, contractId, organizationId },
    });
    if (!ben) throw new NotFoundException('Beneficiary seat not found.');
    if (ben.role === 'PRIMARY') {
      throw new BadRequestException('Cannot remove primary contract holder.');
    }

    const updated = await this.prisma.membershipBeneficiary.update({
      where: { id: ben.id },
      data: { status: 'REMOVED', removedAt: new Date() },
    });
    await this.prisma.membershipEvent.create({
      data: {
        organizationId,
        contractId,
        eventType: 'BENEFICIARY_REMOVED',
        effectiveDate: new Date(),
        description: `Removed beneficiary seat ${beneficiaryId}.`,
        actorUserId,
      },
    });
    return updated;
  }

  /**
   * Generates a secure single-use invitation link for explicit FORGE app Member Account Linking.
   * Stores SHA-256 hash only; returns raw token once to authorized gym staff.
   */
  async createMemberPortalInvitation(
    organizationId: string,
    actorUserId: string,
    customerId: string,
    dto: CreateMembershipInvitationDto,
  ) {
    const customer = await this.prisma.customer.findFirst({
      where: { id: customerId, organizationId },
    });
    if (!customer) throw new NotFoundException('Customer not found.');
    if (customer.linkedUserId) {
      throw new ConflictException('Customer is already linked to a FORGE user account.');
    }

    const rawToken = `fgm_${crypto.randomBytes(24).toString('base64url')}`;
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = new Date(
      Date.now() + (dto.expiresInHours ?? 72) * 3600 * 1000,
    );

    const invitation = await this.prisma.membershipInvitation.create({
      data: {
        organizationId,
        branchId: dto.branchId ?? customer.homeBranchId ?? null,
        customerId: customer.id,
        tokenHash,
        tokenPreview: rawToken.slice(0, 10) + '...',
        invitedContact: dto.invitedContact?.trim() || customer.phone || customer.email || null,
        expiresAt,
        status: 'PENDING',
        createdByUserId: actorUserId,
      },
    });

    await this.auditService.record({
      organizationId,
      branchId: invitation.branchId ?? undefined,
      actorUserId,
      action: 'MEMBER_PORTAL_INVITATION_CREATED',
      resourceType: 'MEMBERSHIP_INVITATION',
      resourceId: invitation.id,
      metadata: {
        customerId: customer.id,
        expiresAt: expiresAt.toISOString(),
      },
    });

    return {
      invitationId: invitation.id,
      customerId: customer.id,
      customerName: customer.fullName,
      expiresAt: expiresAt.toISOString(),
      inviteToken: rawToken,
      status: invitation.status,
    };
  }

  async getContractDetail(organizationId: string, contractId: string) {
    const c = await this.prisma.membershipContract.findFirst({
      where: { id: contractId, organizationId },
      include: {
        organization: true,
        branch: { select: { id: true, code: true, name: true } },
        customer: { select: { id: true, customerCode: true, fullName: true, phone: true, linkedUserId: true } },
        plan: { select: { id: true, code: true, name: true, currentVersion: true } },
        beneficiaries: {
          where: { status: 'ACTIVE' },
          include: { customer: { select: { id: true, customerCode: true, fullName: true, phone: true } } },
        },
        freezes: { orderBy: { createdAt: 'desc' } },
        extensions: { orderBy: { createdAt: 'desc' } },
        cancellations: { orderBy: { createdAt: 'desc' } },
        events: { orderBy: { createdAt: 'desc' }, take: 50 },
        invoices: {
          select: {
            id: true,
            draftNumber: true,
            invoiceNumber: true,
            status: true,
            paymentStatus: true,
            grandTotalPaise: true,
            paidPaise: true,
            outstandingPaise: true,
          },
        },
      },
    });
    if (!c) throw new NotFoundException('Membership contract not found.');

    const cur = c.organization.baseCurrency;
    const exp = c.organization.currencyExponent;
    return {
      id: c.id,
      contractNumber: c.contractNumber,
      versionNumber: c.versionNumber,
      planName: c.planNameSnapshot,
      planKind: c.planKindSnapshot,
      status: c.status,
      paymentStatus: c.paymentStatusSnapshot,
      startDate: formatDateIso(c.startDate),
      endDate: formatDateIso(c.endDate),
      originalEndDate: formatDateIso(c.originalEndDate),
      isFamilyOrCorporate: c.isFamilyOrCorporate,
      seatLimit: c.seatLimit,
      freezeAllowed: c.freezeAllowedSnapshot,
      maxFreezeDays: c.maxFreezeDaysSnapshot,
      minFreezeDays: c.minFreezeDaysSnapshot,
      totalFrozenDays: c.totalFrozenDays,
      totalExtendedDays: c.totalExtendedDays,
      gracePeriodDays: c.gracePeriodDaysSnapshot,
      renewedFromContractId: c.renewedFromContractId,
      replacedByContractId: c.replacedByContractId,
      price: toMoney(c.priceSnapshotPaise, cur, exp),
      branch: c.branch,
      customer: c.customer,
      plan: c.plan,
      beneficiaries: c.beneficiaries,
      freezes: c.freezes.map((f) => ({
        id: f.id,
        status: f.status,
        startDate: formatDateIso(f.startDate),
        plannedEndDate: formatDateIso(f.plannedEndDate),
        actualEndDate: f.actualEndDate ? formatDateIso(f.actualEndDate) : null,
        frozenDaysCalculated: f.frozenDaysCalculated,
        extendedDaysApplied: f.extendedDaysApplied,
        pauseRevenueRecognition: f.pauseRevenueRecognition,
        freezeFee: toMoney(f.freezeFeePaise, cur, exp),
        reason: f.reason,
        requestedByCustomer: f.requestedByCustomer,
      })),
      extensions: c.extensions.map((ex) => ({
        id: ex.id,
        extensionType: ex.extensionType,
        daysAdded: ex.daysAdded,
        previousEndDate: formatDateIso(ex.previousEndDate),
        newEndDate: formatDateIso(ex.newEndDate),
        amount: toMoney(ex.amountPaise, cur, exp),
        reason: ex.reason,
      })),
      cancellations: c.cancellations.map((ca) => ({
        id: ca.id,
        cancellationDate: formatDateIso(ca.cancellationDate),
        accessAction: ca.accessAction,
        reasonCategory: ca.reasonCategory,
        reasonDetail: ca.reasonDetail,
        refundAmount: toMoney(ca.refundAmountPaise, cur, exp),
        creditNoteId: ca.creditNoteId,
      })),
      events: c.events.map((ev) => ({
        id: ev.id,
        eventType: ev.eventType,
        fromStatus: ev.fromStatus,
        toStatus: ev.toStatus,
        effectiveDate: formatDateIso(ev.effectiveDate),
        description: ev.description,
        invoiceId: ev.invoiceId,
        creditNoteId: ev.creditNoteId,
        createdAt: ev.createdAt.toISOString(),
      })),
      invoices: c.invoices.map((i) => ({
        id: i.id,
        number: i.invoiceNumber ?? i.draftNumber,
        status: i.status,
        paymentStatus: i.paymentStatus,
        grandTotal: toMoney(i.grandTotalPaise, cur, exp),
        paid: toMoney(i.paidPaise, cur, exp),
        outstanding: toMoney(i.outstandingPaise, cur, exp),
      })),
    };
  }
}
