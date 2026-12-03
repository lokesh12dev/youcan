import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  InvoicePaymentStatus,
  MembershipContractStatus,
  MembershipPlanKind,
  Prisma,
  TaxMode,
} from '@prisma/client';
import { MoneyHelper } from '../../common/money/money.helper';
import { PrismaService } from '../../prisma/prisma.service';
import { AccountingSetupService } from '../accounting/accounting-setup.service';
import { OwnerAuditService } from '../audit/owner-audit.service';
import { OwnerResolvedContext } from '../rbac/owner-rbac.decorator';
import { AttachmentsService } from './attachments.service';
import {
  CreateCommitmentDto,
  CreateCustomerDto,
  CreateMembershipContractDto,
  CreateMembershipPlanDto,
  UpdateCustomerDto,
} from './finance.dto';
import {
  allocateOperationalNumberTx,
  assertBranchInEntityTx,
  formatDateIso,
  normalizePhoneDigits,
  parseIsoDateStrict,
  resolveEffectiveBranchFilter,
  toMoney,
} from './finance.helpers';

@Injectable()
export class ClientsPlansService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly setupService: AccountingSetupService,
    private readonly auditService: OwnerAuditService,
    private readonly attachmentsService: AttachmentsService,
  ) {}

  private addDaysUtc(d: Date, days: number): Date {
    return new Date(d.getTime() + days * 86400000);
  }

  private addMonthsMinusOneDayUtc(d: Date, months: number): Date {
    const endExcl = new Date(
      Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, d.getUTCDate()),
    );
    return this.addDaysUtc(endExcl, -1);
  }

  async checkDuplicatePhone(
    organizationId: string,
    phone: string,
    excludeCustomerId?: string,
  ) {
    const normalized = normalizePhoneDigits(phone);
    if (!normalized) return [];
    return this.prisma.customer.findMany({
      where: {
        organizationId,
        normalizedPhone: normalized,
        ...(excludeCustomerId ? { id: { not: excludeCustomerId } } : {}),
      },
      select: {
        id: true,
        customerCode: true,
        fullName: true,
        phone: true,
        status: true,
      },
      take: 10,
    });
  }

  async createCustomer(
    organizationId: string,
    actorUserId: string,
    dto: CreateCustomerDto,
  ) {
    const { organization, legalEntity } = await this.setupService.resolveEntity(
      organizationId,
    );

    if (dto.photoAttachmentId) {
      await this.attachmentsService.assertAttachmentInOrg(
        organization.id,
        dto.photoAttachmentId,
      );
    }

    const normalizedPhone = normalizePhoneDigits(dto.phone);
    const duplicatePhoneWarnings = normalizedPhone
      ? await this.checkDuplicatePhone(organization.id, normalizedPhone)
      : [];

    const created = await this.prisma.$transaction(async (tx) => {
      if (dto.homeBranchId) {
        const branch = await tx.branch.findFirst({
          where: { id: dto.homeBranchId, organizationId: organization.id },
        });
        if (!branch) {
          throw new BadRequestException(
            'homeBranchId does not exist inside this organization.',
          );
        }
      }

      if (dto.assignedTrainerUserId) {
        const trainerMem = await tx.orgMembership.findFirst({
          where: {
            organizationId: organization.id,
            userId: dto.assignedTrainerUserId,
            isActive: true,
            revokedAt: null,
          },
        });
        if (!trainerMem) {
          throw new BadRequestException(
            'Assigned trainer does not hold an active membership in this organization.',
          );
        }
      }

      if (dto.linkedUserId) {
        const linkedUser = await tx.user.findUnique({
          where: { id: dto.linkedUserId },
          select: { id: true },
        });
        if (!linkedUser) {
          throw new NotFoundException('Referenced FORGE app user not found.');
        }
        const alreadyLinked = await tx.customer.findUnique({
          where: {
            organizationId_linkedUserId: {
              organizationId: organization.id,
              linkedUserId: dto.linkedUserId,
            },
          },
        });
        if (alreadyLinked) {
          throw new ConflictException(
            `This FORGE app user is already linked to customer ${alreadyLinked.customerCode}.`,
          );
        }
      }

      const customerCode = await allocateOperationalNumberTx(
        tx,
        organization.id,
        legalEntity.id,
        'CUST',
        'CUST',
      );

      return tx.customer.create({
        data: {
          organizationId: organization.id,
          homeBranchId: dto.homeBranchId ?? null,
          customerCode,
          fullName: dto.fullName.trim(),
          phone: dto.phone?.trim() || null,
          normalizedPhone,
          email: dto.email?.trim() || null,
          photoAttachmentId: dto.photoAttachmentId ?? null,
          joiningDate: dto.joiningDate
            ? parseIsoDateStrict(dto.joiningDate)
            : new Date(
                Date.UTC(
                  new Date().getUTCFullYear(),
                  new Date().getUTCMonth(),
                  new Date().getUTCDate(),
                ),
              ),
          membershipInterest: dto.membershipInterest?.trim() || null,
          assignedTrainerUserId: dto.assignedTrainerUserId ?? null,
          preferredContact: dto.preferredContact ?? 'NONE',
          communicationConsent: Boolean(dto.communicationConsent),
          notes: dto.notes?.trim() || null,
          status: 'ACTIVE',
          linkedUserId: dto.linkedUserId ?? null,
          createdByUserId: actorUserId,
        },
        include: {
          homeBranch: { select: { id: true, code: true, name: true } },
        },
      });
    });

    await this.auditService.record({
      organizationId: organization.id,
      branchId: created.homeBranchId ?? undefined,
      actorUserId,
      action: 'CUSTOMER_CREATED',
      resourceType: 'CUSTOMER',
      resourceId: created.id,
      metadata: {
        customerCode: created.customerCode,
        duplicatePhoneCount: duplicatePhoneWarnings.length,
        hasLinkedUser: Boolean(created.linkedUserId),
      },
    });

    return {
      customer: {
        id: created.id,
        customerCode: created.customerCode,
        fullName: created.fullName,
        phone: created.phone,
        email: created.email,
        joiningDate: formatDateIso(created.joiningDate),
        homeBranch: created.homeBranch,
        status: created.status,
        preferredContact: created.preferredContact,
        communicationConsent: created.communicationConsent,
        linkedUserId: created.linkedUserId,
      },
      duplicatePhoneWarnings,
    };
  }

  async updateCustomer(
    organizationId: string,
    actorUserId: string,
    customerId: string,
    dto: UpdateCustomerDto,
  ) {
    const existing = await this.prisma.customer.findFirst({
      where: { id: customerId, organizationId },
    });
    if (!existing) throw new NotFoundException('Customer not found.');

    const normalizedPhone =
      dto.phone !== undefined
        ? normalizePhoneDigits(dto.phone)
        : existing.normalizedPhone;

    const duplicatePhoneWarnings =
      dto.phone !== undefined && normalizedPhone
        ? await this.checkDuplicatePhone(organizationId, normalizedPhone, customerId)
        : [];

    if (dto.homeBranchId) {
      const branch = await this.prisma.branch.findFirst({
        where: { id: dto.homeBranchId, organizationId },
      });
      if (!branch) throw new BadRequestException('Branch not found in organization.');
    }

    if (dto.linkedUserId) {
      const user = await this.prisma.user.findUnique({ where: { id: dto.linkedUserId } });
      if (!user) throw new NotFoundException('Referenced FORGE user not found.');
      const clash = await this.prisma.customer.findFirst({
        where: {
          organizationId,
          linkedUserId: dto.linkedUserId,
          id: { not: customerId },
        },
      });
      if (clash) {
        throw new ConflictException(
          `FORGE user is already linked to customer ${clash.customerCode}.`,
        );
      }
    }

    const updated = await this.prisma.customer.update({
      where: { id: existing.id },
      data: {
        ...(dto.homeBranchId !== undefined ? { homeBranchId: dto.homeBranchId } : {}),
        ...(dto.fullName !== undefined ? { fullName: dto.fullName.trim() } : {}),
        ...(dto.phone !== undefined
          ? { phone: dto.phone?.trim() || null, normalizedPhone }
          : {}),
        ...(dto.email !== undefined ? { email: dto.email?.trim() || null } : {}),
        ...(dto.membershipInterest !== undefined
          ? { membershipInterest: dto.membershipInterest?.trim() || null }
          : {}),
        ...(dto.assignedTrainerUserId !== undefined
          ? { assignedTrainerUserId: dto.assignedTrainerUserId }
          : {}),
        ...(dto.preferredContact !== undefined
          ? { preferredContact: dto.preferredContact }
          : {}),
        ...(dto.communicationConsent !== undefined
          ? { communicationConsent: dto.communicationConsent }
          : {}),
        ...(dto.notes !== undefined ? { notes: dto.notes?.trim() || null } : {}),
        ...(dto.linkedUserId !== undefined ? { linkedUserId: dto.linkedUserId } : {}),
        ...(dto.status !== undefined ? { status: dto.status } : {}),
      },
      include: { homeBranch: { select: { id: true, code: true, name: true } } },
    });

    await this.auditService.record({
      organizationId,
      branchId: updated.homeBranchId ?? undefined,
      actorUserId,
      action: 'CUSTOMER_UPDATED',
      resourceType: 'CUSTOMER',
      resourceId: updated.id,
    });

    return { customer: updated, duplicatePhoneWarnings };
  }

  async addCommitment(
    organizationId: string,
    actorUserId: string,
    customerId: string,
    dto: CreateCommitmentDto,
  ) {
    const customer = await this.prisma.customer.findFirst({
      where: { id: customerId, organizationId },
    });
    if (!customer) throw new NotFoundException('Customer not found.');

    if (dto.invoiceId) {
      const inv = await this.prisma.invoice.findFirst({
        where: { id: dto.invoiceId, customerId, organizationId },
      });
      if (!inv) {
        throw new BadRequestException('Invoice does not belong to this customer.');
      }
    }

    const amt = MoneyHelper.parseMinorUnitsInput(dto.promisedAmountPaiseStr);
    const created = await this.prisma.customerCommitment.create({
      data: {
        organizationId,
        customerId,
        invoiceId: dto.invoiceId ?? null,
        assignedEmployeeId: dto.assignedEmployeeId ?? null,
        promisedDate: parseIsoDateStrict(dto.promisedDate),
        promisedAmountPaise: amt,
        note: dto.note.trim(),
        status: 'OPEN',
        createdByUserId: actorUserId,
      },
    });

    await this.auditService.record({
      organizationId,
      branchId: customer.homeBranchId ?? undefined,
      actorUserId,
      action: 'CUSTOMER_COMMITMENT_RECORDED',
      resourceType: 'CUSTOMER_COMMITMENT',
      resourceId: created.id,
      metadata: {
        customerId,
        promisedDate: dto.promisedDate,
        promisedAmountPaiseStr: amt.toString(),
      },
    });

    return {
      id: created.id,
      customerId: created.customerId,
      invoiceId: created.invoiceId,
      assignedEmployeeId: created.assignedEmployeeId,
      promisedDate: formatDateIso(created.promisedDate),
      promisedAmountPaiseStr: created.promisedAmountPaise.toString(),
      note: created.note,
      status: created.status,
      createdAt: created.createdAt.toISOString(),
    };
  }

  async listCustomers(
    organizationId: string,
    filters: { branchId?: string; status?: string; q?: string },
    ownerCtx?: OwnerResolvedContext,
  ) {
    const org = await this.prisma.organization.findUniqueOrThrow({
      where: { id: organizationId },
    });
    const branchId = ownerCtx
      ? resolveEffectiveBranchFilter(ownerCtx, filters.branchId, true)
      : filters.branchId;

    const customers = await this.prisma.customer.findMany({
      where: {
        organizationId,
        ...(branchId ? { homeBranchId: branchId } : {}),
        ...(filters.status
          ? { status: filters.status as Prisma.EnumCustomerStatusFilter }
          : {}),
        ...(filters.q?.trim()
          ? {
              OR: [
                { fullName: { contains: filters.q.trim(), mode: 'insensitive' } },
                { customerCode: { contains: filters.q.trim(), mode: 'insensitive' } },
                { phone: { contains: filters.q.trim(), mode: 'insensitive' } },
                { email: { contains: filters.q.trim(), mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: {
        homeBranch: { select: { id: true, code: true, name: true } },
        contracts: {
          orderBy: { startDate: 'desc' },
          take: 1,
          select: {
            id: true,
            contractNumber: true,
            planNameSnapshot: true,
            status: true,
            startDate: true,
            endDate: true,
          },
        },
        invoices: {
          where: { status: 'POSTED' },
          select: { outstandingPaise: true },
        },
        payments: {
          where: { status: 'POSTED' },
          select: { unallocatedAdvancePaise: true },
        },
      },
      orderBy: [{ createdAt: 'desc' }],
      take: 200,
    });

    const cur = org.baseCurrency;
    const exp = org.currencyExponent;

    return customers.map((c) => {
      const openAr = c.invoices.reduce((a, i) => a + i.outstandingPaise, 0n);
      const advances = c.payments.reduce((a, p) => a + p.unallocatedAdvancePaise, 0n);
      const latestContract = c.contracts[0] ?? null;
      return {
        id: c.id,
        customerCode: c.customerCode,
        fullName: c.fullName,
        phone: c.phone,
        email: c.email,
        joiningDate: formatDateIso(c.joiningDate),
        status: c.status,
        preferredContact: c.preferredContact,
        communicationConsent: c.communicationConsent,
        homeBranch: c.homeBranch,
        linkedUserId: c.linkedUserId,
        outstandingBalance: toMoney(openAr, cur, exp),
        unallocatedAdvance: toMoney(advances, cur, exp),
        latestMembership: latestContract
          ? {
              id: latestContract.id,
              contractNumber: latestContract.contractNumber,
              planName: latestContract.planNameSnapshot,
              status: latestContract.status,
              startDate: formatDateIso(latestContract.startDate),
              endDate: formatDateIso(latestContract.endDate),
            }
          : null,
      };
    });
  }

  /**
   * Commercial Client 360 profile. Strictly excludes all private member fitness
   * logs (workouts, nutrition, AI form checks, /space chats) per Member Privacy Firewall.
   */
  async getCustomer360(
    organizationId: string,
    customerId: string,
    ownerCtx?: OwnerResolvedContext,
  ) {
    const customer = await this.prisma.customer.findFirst({
      where: { id: customerId, organizationId },
      include: {
        organization: true,
        homeBranch: { select: { id: true, code: true, name: true } },
        assignedTrainer: { select: { id: true, name: true } },
        photoAttachment: {
          select: { id: true, originalFileName: true, mimeType: true, sizeBytes: true },
        },
        contracts: {
          orderBy: { startDate: 'desc' },
          include: {
            branch: { select: { id: true, code: true, name: true } },
            plan: { select: { id: true, code: true, name: true, planKind: true } },
          },
        },
        invoices: {
          orderBy: [{ issueDate: 'desc' }, { createdAt: 'desc' }],
          include: {
            branch: { select: { id: true, code: true, name: true } },
          },
        },
        payments: {
          orderBy: [{ paymentDate: 'desc' }, { createdAt: 'desc' }],
          include: {
            financialAccount: { select: { id: true, name: true } },
            receipt: { select: { id: true, receiptNumber: true, issuedDate: true } },
            attachment: {
              select: { id: true, originalFileName: true, mimeType: true, sizeBytes: true },
            },
          },
        },
        creditNotes: {
          orderBy: [{ issueDate: 'desc' }, { createdAt: 'desc' }],
        },
        refunds: {
          orderBy: [{ refundDate: 'desc' }, { createdAt: 'desc' }],
        },
        commitments: {
          orderBy: { promisedDate: 'asc' },
          include: {
            assignedEmployee: { select: { id: true, name: true } },
          },
        },
      },
    });
    if (!customer) throw new NotFoundException('Customer not found.');

    if (ownerCtx && !ownerCtx.hasAllBranchAccess && customer.homeBranchId) {
      if (!ownerCtx.allowedBranchIds.includes(customer.homeBranchId)) {
        throw new NotFoundException('Customer not found in your branch scope.');
      }
    }

    const cur = customer.organization.baseCurrency;
    const exp = customer.organization.currencyExponent;

    const totalInvoicedPaise = customer.invoices
      .filter((i) => i.status === 'POSTED')
      .reduce((a, i) => a + i.grandTotalPaise, 0n);
    const totalPaidPaise = customer.payments
      .filter((p) => p.status === 'POSTED')
      .reduce((a, p) => a + p.amountPaise, 0n);
    const totalRefundedPaise = customer.refunds
      .filter((r) => r.status === 'POSTED')
      .reduce((a, r) => a + r.amountPaise, 0n);
    const outstandingArPaise = customer.invoices
      .filter((i) => i.status === 'POSTED')
      .reduce((a, i) => a + i.outstandingPaise, 0n);
    const unallocatedAdvancePaise = customer.payments
      .filter((p) => p.status === 'POSTED')
      .reduce((a, p) => a + p.unallocatedAdvancePaise, 0n);

    // Commercial activity timeline built chronologically from commercial docs only
    const timeline: Array<{
      at: string;
      kind: string;
      title: string;
      detail: string;
      referenceId: string;
    }> = [];

    timeline.push({
      at: customer.createdAt.toISOString(),
      kind: 'CUSTOMER_CREATED',
      title: `Client profile ${customer.customerCode} created`,
      detail: `Joined ${formatDateIso(customer.joiningDate)}`,
      referenceId: customer.id,
    });
    for (const c of customer.contracts) {
      timeline.push({
        at: c.createdAt.toISOString(),
        kind: 'MEMBERSHIP_CONTRACT',
        title: `Contract ${c.contractNumber}: ${c.planNameSnapshot}`,
        detail: `${formatDateIso(c.startDate)} to ${formatDateIso(c.endDate)} (${c.status})`,
        referenceId: c.id,
      });
    }
    for (const inv of customer.invoices) {
      timeline.push({
        at: inv.createdAt.toISOString(),
        kind: 'INVOICE',
        title: `Invoice ${inv.invoiceNumber ?? inv.draftNumber} (${inv.status})`,
        detail: `Total ${MoneyHelper.paiseToDecimalString(inv.grandTotalPaise, exp)} | Due ${formatDateIso(inv.dueDate)} | Outstanding ${MoneyHelper.paiseToDecimalString(inv.outstandingPaise, exp)}`,
        referenceId: inv.id,
      });
    }
    for (const pay of customer.payments) {
      timeline.push({
        at: pay.createdAt.toISOString(),
        kind: 'PAYMENT',
        title: `Payment ${pay.paymentNumber ?? 'PENDING'} (${pay.status})`,
        detail: `${MoneyHelper.paiseToDecimalString(pay.amountPaise, exp)} via ${pay.paymentMethod} -> ${pay.financialAccount.name}`,
        referenceId: pay.id,
      });
    }
    for (const com of customer.commitments) {
      timeline.push({
        at: com.createdAt.toISOString(),
        kind: 'COMMITMENT',
        title: `Payment promise for ${formatDateIso(com.promisedDate)}`,
        detail: `${MoneyHelper.paiseToDecimalString(com.promisedAmountPaise, exp)} — ${com.note}`,
        referenceId: com.id,
      });
    }
    timeline.sort((a, b) => b.at.localeCompare(a.at));

    const documents = [
      ...(customer.photoAttachment
        ? [{ kind: 'CUSTOMER_PHOTO', ...customer.photoAttachment }]
        : []),
      ...customer.payments
        .filter((p) => p.attachment)
        .map((p) => ({
          kind: 'PAYMENT_PROOF',
          paymentId: p.id,
          ...p.attachment!,
        })),
    ];

    return {
      overview: {
        id: customer.id,
        customerCode: customer.customerCode,
        fullName: customer.fullName,
        phone: customer.phone,
        email: customer.email,
        joiningDate: formatDateIso(customer.joiningDate),
        membershipInterest: customer.membershipInterest,
        homeBranch: customer.homeBranch,
        assignedTrainer: customer.assignedTrainer,
        preferredContact: customer.preferredContact,
        communicationConsent: customer.communicationConsent,
        notes: customer.notes,
        status: customer.status,
        linkedUserId: customer.linkedUserId,
        privacyNotice:
          'Member fitness, nutrition, AI posture, and Space coaching logs are isolated by the FORGE Member Privacy Firewall.',
      },
      summary: {
        totalInvoiced: toMoney(totalInvoicedPaise, cur, exp),
        totalPaid: toMoney(totalPaidPaise, cur, exp),
        totalRefunded: toMoney(totalRefundedPaise, cur, exp),
        outstandingBalance: toMoney(outstandingArPaise, cur, exp),
        unallocatedAdvance: toMoney(unallocatedAdvancePaise, cur, exp),
      },
      memberships: customer.contracts.map((c) => ({
        id: c.id,
        contractNumber: c.contractNumber,
        planName: c.planNameSnapshot,
        planKind: c.planKindSnapshot,
        price: toMoney(c.priceSnapshotPaise, cur, exp),
        registrationFee: toMoney(c.registrationFeeSnapshotPaise, cur, exp),
        recognitionPolicy: c.recognitionPolicySnapshot,
        allowPartialActivation: c.allowPartialActivationSnapshot,
        startDate: formatDateIso(c.startDate),
        endDate: formatDateIso(c.endDate),
        status: c.status,
        paymentStatus: c.paymentStatusSnapshot,
        branch: c.branch,
      })),
      invoices: customer.invoices.map((i) => ({
        id: i.id,
        draftNumber: i.draftNumber,
        invoiceNumber: i.invoiceNumber,
        invoiceType: i.invoiceType,
        status: i.status,
        paymentStatus: i.paymentStatus,
        issueDate: formatDateIso(i.issueDate),
        dueDate: formatDateIso(i.dueDate),
        grandTotal: toMoney(i.grandTotalPaise, cur, exp),
        paid: toMoney(i.paidPaise, cur, exp),
        credited: toMoney(i.creditedPaise, cur, exp),
        outstanding: toMoney(i.outstandingPaise, cur, exp),
        branch: i.branch,
      })),
      payments: customer.payments.map((p) => ({
        id: p.id,
        paymentNumber: p.paymentNumber,
        receiptNumber: p.receipt?.receiptNumber ?? null,
        paymentDate: formatDateIso(p.paymentDate),
        status: p.status,
        verificationStatus: p.verificationStatus,
        paymentMethod: p.paymentMethod,
        transactionReference: p.transactionReference,
        financialAccount: p.financialAccount,
        amount: toMoney(p.amountPaise, cur, exp),
        allocated: toMoney(p.allocatedPaise, cur, exp),
        refunded: toMoney(p.refundedPaise, cur, exp),
        unallocatedAdvance: toMoney(p.unallocatedAdvancePaise, cur, exp),
      })),
      creditNotes: customer.creditNotes.map((cn) => ({
        id: cn.id,
        creditNoteNumber: cn.creditNoteNumber,
        status: cn.status,
        issueDate: formatDateIso(cn.issueDate),
        reason: cn.reason,
        totalAmount: toMoney(cn.totalAmountPaise, cur, exp),
        applied: toMoney(cn.appliedPaise, cur, exp),
        refunded: toMoney(cn.refundedPaise, cur, exp),
      })),
      refunds: customer.refunds.map((r) => ({
        id: r.id,
        refundNumber: r.refundNumber,
        status: r.status,
        refundDate: formatDateIso(r.refundDate),
        method: r.method,
        reason: r.reason,
        amount: toMoney(r.amountPaise, cur, exp),
      })),
      commitments: customer.commitments.map((com) => ({
        id: com.id,
        promisedDate: formatDateIso(com.promisedDate),
        promisedAmount: toMoney(com.promisedAmountPaise, cur, exp),
        note: com.note,
        status: com.status,
        assignedEmployee: com.assignedEmployee,
      })),
      documents,
      activityTimeline: timeline,
    };
  }

  async createMembershipPlan(
    organizationId: string,
    actorUserId: string,
    dto: CreateMembershipPlanDto,
  ) {
    const { organization, legalEntity } = await this.setupService.resolveEntity(
      organizationId,
      dto.legalEntityId,
    );
    const pricePaise = MoneyHelper.parseMinorUnitsInput(dto.pricePaiseStr);
    const regFeePaise = MoneyHelper.parseMinorUnitsInput(
      dto.registrationFeePaiseStr ?? '0',
    );

    if (dto.branchId) {
      await this.prisma.$transaction((tx) =>
        assertBranchInEntityTx(tx, organization.id, legalEntity.id, dto.branchId!),
      );
    }

    if (dto.taxCodeId) {
      const tc = await this.prisma.taxCode.findFirst({
        where: { id: dto.taxCodeId, legalEntityId: legalEntity.id, isActive: true },
      });
      if (!tc) throw new NotFoundException('TaxCode not found.');
    }

    const existing = await this.prisma.membershipPlan.findUnique({
      where: {
        legalEntityId_code: {
          legalEntityId: legalEntity.id,
          code: dto.code.trim().toUpperCase(),
        },
      },
    });
    if (existing) {
      throw new ConflictException(`Membership plan code ${dto.code} already exists.`);
    }

    const freezeFeePaise = MoneyHelper.parseMinorUnitsInput(
      dto.defaultFreezeFeePaiseStr ?? '0',
    );
    const beneficiaryLimit =
      dto.beneficiaryLimit ??
      (dto.planKind === 'FAMILY' ? 4 : dto.planKind === 'CORPORATE' ? 10 : 1);

    const plan = await this.prisma.$transaction(async (tx) => {
      const createdPlan = await tx.membershipPlan.create({
        data: {
          organizationId: organization.id,
          legalEntityId: legalEntity.id,
          branchId: dto.branchId ?? null,
          code: dto.code.trim().toUpperCase(),
          name: dto.name.trim(),
          planKind: dto.planKind,
          currentVersion: 1,
          durationDays: dto.durationDays,
          durationMonths: dto.durationMonths ?? null,
          pricePaise,
          registrationFeePaise: regFeePaise,
          currency: organization.baseCurrency,
          taxCodeId: dto.taxCodeId ?? null,
          taxMode: dto.taxMode ?? TaxMode.NONE,
          recognitionPolicy: dto.recognitionPolicy,
          allowPartialActivation: Boolean(dto.allowPartialActivation),
          freezeAllowed: dto.freezeAllowed ?? true,
          maxFreezeDaysPerTerm: dto.maxFreezeDaysPerTerm ?? 30,
          minFreezeDays: dto.minFreezeDays ?? 7,
          defaultFreezeFeePaise: freezeFeePaise,
          gracePeriodDays: dto.gracePeriodDays ?? 3,
          defaultCheckinCooldownMinutes: dto.defaultCheckinCooldownMinutes ?? 15,
          beneficiaryLimit,
          description: dto.description?.trim() || null,
          isActive: true,
        },
        include: {
          branch: { select: { id: true, code: true, name: true } },
          taxCode: { select: { id: true, code: true, name: true, rateBps: true } },
        },
      });

      await tx.membershipPlanVersion.create({
        data: {
          organizationId: organization.id,
          planId: createdPlan.id,
          versionNumber: 1,
          name: createdPlan.name,
          durationDays: createdPlan.durationDays,
          durationMonths: createdPlan.durationMonths,
          pricePaise: createdPlan.pricePaise,
          registrationFeePaise: createdPlan.registrationFeePaise,
          recognitionPolicy: createdPlan.recognitionPolicy,
          allowPartialActivation: createdPlan.allowPartialActivation,
          freezeAllowed: createdPlan.freezeAllowed,
          maxFreezeDaysPerTerm: createdPlan.maxFreezeDaysPerTerm,
          minFreezeDays: createdPlan.minFreezeDays,
          defaultFreezeFeePaise: createdPlan.defaultFreezeFeePaise,
          gracePeriodDays: createdPlan.gracePeriodDays,
          defaultCheckinCooldownMinutes: createdPlan.defaultCheckinCooldownMinutes,
          beneficiaryLimit: createdPlan.beneficiaryLimit,
          changeSummary: 'Initial plan version v1',
          createdByUserId: actorUserId,
        },
      });

      return createdPlan;
    });

    await this.auditService.record({
      organizationId: organization.id,
      branchId: plan.branchId ?? undefined,
      actorUserId,
      action: 'MEMBERSHIP_PLAN_CREATED',
      resourceType: 'MEMBERSHIP_PLAN',
      resourceId: plan.id,
      metadata: { code: plan.code, pricePaiseStr: pricePaise.toString(), version: 1 },
    });

    return {
      id: plan.id,
      organizationId: plan.organizationId,
      legalEntityId: plan.legalEntityId,
      branchId: plan.branchId,
      code: plan.code,
      name: plan.name,
      planKind: plan.planKind,
      currentVersion: plan.currentVersion,
      durationDays: plan.durationDays,
      durationMonths: plan.durationMonths,
      taxCodeId: plan.taxCodeId,
      taxMode: plan.taxMode,
      recognitionPolicy: plan.recognitionPolicy,
      allowPartialActivation: plan.allowPartialActivation,
      freezeAllowed: plan.freezeAllowed,
      maxFreezeDaysPerTerm: plan.maxFreezeDaysPerTerm,
      minFreezeDays: plan.minFreezeDays,
      gracePeriodDays: plan.gracePeriodDays,
      beneficiaryLimit: plan.beneficiaryLimit,
      description: plan.description,
      isActive: plan.isActive,
      branch: plan.branch,
      taxCode: plan.taxCode,
      price: toMoney(plan.pricePaise, organization.baseCurrency, organization.currencyExponent),
      registrationFee: toMoney(
        plan.registrationFeePaise,
        organization.baseCurrency,
        organization.currencyExponent,
      ),
      defaultFreezeFee: toMoney(
        plan.defaultFreezeFeePaise,
        organization.baseCurrency,
        organization.currencyExponent,
      ),
    };
  }

  async listMembershipPlans(organizationId: string, legalEntityId?: string) {
    const { organization, legalEntity } = await this.setupService.resolveEntity(
      organizationId,
      legalEntityId,
    );
    const plans = await this.prisma.membershipPlan.findMany({
      where: { legalEntityId: legalEntity.id, isActive: true },
      include: {
        branch: { select: { id: true, code: true, name: true } },
        taxCode: { select: { id: true, code: true, name: true, rateBps: true } },
      },
      orderBy: [{ planKind: 'asc' }, { pricePaise: 'asc' }],
    });
    return plans.map((p) => ({
      id: p.id,
      organizationId: p.organizationId,
      legalEntityId: p.legalEntityId,
      branchId: p.branchId,
      code: p.code,
      name: p.name,
      planKind: p.planKind,
      durationDays: p.durationDays,
      durationMonths: p.durationMonths,
      taxCodeId: p.taxCodeId,
      taxMode: p.taxMode,
      recognitionPolicy: p.recognitionPolicy,
      allowPartialActivation: p.allowPartialActivation,
      description: p.description,
      isActive: p.isActive,
      branch: p.branch,
      taxCode: p.taxCode,
      price: toMoney(p.pricePaise, organization.baseCurrency, organization.currencyExponent),
      registrationFee: toMoney(
        p.registrationFeePaise,
        organization.baseCurrency,
        organization.currencyExponent,
      ),
    }));
  }

  private mapPlanKindToRevenueCode(kind: MembershipPlanKind): string {
    switch (kind) {
      case 'PT_PACKAGE':
        return '4020';
      case 'GROUP_CLASS':
        return '4030';
      case 'DAY_PASS':
        return '4040';
      default:
        return '4010';
    }
  }

  async createMembershipContract(
    organizationId: string,
    actorUserId: string,
    dto: CreateMembershipContractDto,
    ownerCtx?: OwnerResolvedContext,
  ) {
    const { organization, legalEntity } = await this.setupService.resolveEntity(
      organizationId,
      dto.legalEntityId,
    );
    if (ownerCtx) resolveEffectiveBranchFilter(ownerCtx, dto.branchId, false);

    const startDate = parseIsoDateStrict(dto.startDate);

    const created = await this.prisma.$transaction(async (tx) => {
      await assertBranchInEntityTx(tx, organization.id, legalEntity.id, dto.branchId);

      const [customer, plan] = await Promise.all([
        tx.customer.findFirst({
          where: { id: dto.customerId, organizationId: organization.id },
        }),
        tx.membershipPlan.findFirst({
          where: { id: dto.planId, legalEntityId: legalEntity.id, isActive: true },
          include: { taxCode: true },
        }),
      ]);
      if (!customer) throw new NotFoundException('Customer not found.');
      if (!plan) throw new NotFoundException('Membership plan not found.');

      const endDate = plan.durationMonths
        ? this.addMonthsMinusOneDayUtc(startDate, plan.durationMonths)
        : this.addDaysUtc(startDate, plan.durationDays - 1);

      const contractNumber = await allocateOperationalNumberTx(
        tx,
        organization.id,
        legalEntity.id,
        'MEM',
        'MEM',
      );

      const initialStatus =
        plan.pricePaise + plan.registrationFeePaise === 0n
          ? MembershipContractStatus.ACTIVE
          : MembershipContractStatus.PENDING_PAYMENT;

      const contract = await tx.membershipContract.create({
        data: {
          organizationId: organization.id,
          legalEntityId: legalEntity.id,
          branchId: dto.branchId,
          customerId: customer.id,
          planId: plan.id,
          versionNumber: plan.currentVersion,
          contractNumber,
          planNameSnapshot: plan.name,
          planKindSnapshot: plan.planKind,
          isFamilyOrCorporate:
            plan.planKind === 'FAMILY' ||
            plan.planKind === 'CORPORATE' ||
            plan.beneficiaryLimit > 1,
          seatLimit: plan.beneficiaryLimit,
          priceSnapshotPaise: plan.pricePaise,
          registrationFeeSnapshotPaise: plan.registrationFeePaise,
          recognitionPolicySnapshot: plan.recognitionPolicy,
          allowPartialActivationSnapshot: plan.allowPartialActivation,
          freezeAllowedSnapshot: plan.freezeAllowed,
          maxFreezeDaysSnapshot: plan.maxFreezeDaysPerTerm,
          minFreezeDaysSnapshot: plan.minFreezeDays,
          defaultFreezeFeeSnapshotPaise: plan.defaultFreezeFeePaise,
          gracePeriodDaysSnapshot: plan.gracePeriodDays,
          startDate,
          endDate,
          originalEndDate: endDate,
          status: initialStatus,
          activatedAt: initialStatus === 'ACTIVE' ? new Date() : null,
          paymentStatusSnapshot:
            plan.pricePaise + plan.registrationFeePaise === 0n ? 'PAID' : 'UNPAID',
          createdByUserId: actorUserId,
        },
        include: {
          customer: { select: { id: true, customerCode: true, fullName: true } },
          branch: { select: { id: true, code: true, name: true } },
        },
      });

      await tx.membershipBeneficiary.create({
        data: {
          organizationId: organization.id,
          contractId: contract.id,
          customerId: customer.id,
          role: 'PRIMARY',
          status: 'ACTIVE',
          addedByUserId: actorUserId,
        },
      });

      await tx.membershipEvent.create({
        data: {
          organizationId: organization.id,
          contractId: contract.id,
          eventType: initialStatus === 'ACTIVE' ? 'ACTIVATED' : 'CREATED',
          fromStatus: null,
          toStatus: initialStatus,
          effectiveDate: startDate,
          description: `Membership contract ${contract.contractNumber} created on plan ${plan.name} (v${plan.currentVersion}).`,
          actorUserId,
        },
      });

      let draftInvoice: { id: string; draftNumber: string; grandTotalPaise: bigint } | null = null;
      if (dto.createDraftInvoice !== false && plan.pricePaise + plan.registrationFeePaise > 0n) {
        const revCode = this.mapPlanKindToRevenueCode(plan.planKind);
        const revAccount = await tx.account.findFirst({
          where: { legalEntityId: legalEntity.id, code: revCode },
        });
        const regAccount = await tx.account.findFirst({
          where: { legalEntityId: legalEntity.id, code: '4050' },
        });
        if (!revAccount) {
          throw new BadRequestException(`Revenue GL account ${revCode} missing.`);
        }

        const rateBps = plan.taxCode?.rateBps ?? 0;
        const mainTax = MoneyHelper.calculateLineTotals({
          quantityMilliUnits: 1000,
          unitPricePaise: plan.pricePaise,
          discountPaise: 0n,
          taxMode: plan.taxMode,
          taxRateBps: rateBps,
        });

        const deferralMonths =
          plan.recognitionPolicy !== 'IMMEDIATE'
            ? plan.durationMonths ?? Math.max(1, Math.round(plan.durationDays / 30))
            : null;

        const invLines: Array<{
          lineOrder: number;
          description: string;
          accountId: string;
          deferRevenue: boolean;
          deferralMonths: number | null;
          quantity: Prisma.Decimal;
          unitPricePaise: bigint;
          discountPaise: bigint;
          taxCodeId: string | null;
          taxMode: TaxMode;
          taxableBasePaise: bigint;
          cgstPaise: bigint;
          sgstPaise: bigint;
          igstPaise: bigint;
          taxPaise: bigint;
          lineTotalPaise: bigint;
        }> = [
          {
            lineOrder: 1,
            description: `${plan.name} (${formatDateIso(startDate)} to ${formatDateIso(endDate)})`,
            accountId: revAccount.id,
            deferRevenue: plan.recognitionPolicy !== 'IMMEDIATE',
            deferralMonths,
            quantity: new Prisma.Decimal('1'),
            unitPricePaise: plan.pricePaise,
            discountPaise: 0n,
            taxCodeId: plan.taxCodeId,
            taxMode: plan.taxMode,
            taxableBasePaise: mainTax.taxableBasePaise,
            cgstPaise: plan.taxCode?.isIntraStateSplit === false ? 0n : mainTax.cgstPaise,
            sgstPaise: plan.taxCode?.isIntraStateSplit === false ? 0n : mainTax.sgstPaise,
            igstPaise: plan.taxCode?.isIntraStateSplit === false ? mainTax.taxPaise : 0n,
            taxPaise: mainTax.taxPaise,
            lineTotalPaise: mainTax.totalPaise,
          },
        ];

        let regTax = {
          taxableBasePaise: 0n,
          taxPaise: 0n,
          cgstPaise: 0n,
          sgstPaise: 0n,
          totalPaise: 0n,
        };
        if (plan.registrationFeePaise > 0n && regAccount) {
          regTax = MoneyHelper.calculateLineTotals({
            quantityMilliUnits: 1000,
            unitPricePaise: plan.registrationFeePaise,
            discountPaise: 0n,
            taxMode: plan.taxMode,
            taxRateBps: rateBps,
          });
          invLines.push({
            lineOrder: 2,
            description: `One-time Registration Fee — ${plan.name}`,
            accountId: regAccount.id,
            deferRevenue: false,
            deferralMonths: null,
            quantity: new Prisma.Decimal('1'),
            unitPricePaise: plan.registrationFeePaise,
            discountPaise: 0n,
            taxCodeId: plan.taxCodeId,
            taxMode: plan.taxMode,
            taxableBasePaise: regTax.taxableBasePaise,
            cgstPaise: plan.taxCode?.isIntraStateSplit === false ? 0n : regTax.cgstPaise,
            sgstPaise: plan.taxCode?.isIntraStateSplit === false ? 0n : regTax.sgstPaise,
            igstPaise: plan.taxCode?.isIntraStateSplit === false ? regTax.taxPaise : 0n,
            taxPaise: regTax.taxPaise,
            lineTotalPaise: regTax.totalPaise,
          });
        }

        const subtotal = mainTax.taxableBasePaise + regTax.taxableBasePaise;
        const taxTotal = mainTax.taxPaise + regTax.taxPaise;
        const grandTotal = mainTax.totalPaise + regTax.totalPaise;

        const draftNumber = await allocateOperationalNumberTx(
          tx,
          organization.id,
          legalEntity.id,
          'INV_DRAFT',
          'DRAFT-INV',
        );

        draftInvoice = await tx.invoice.create({
          data: {
            organizationId: organization.id,
            legalEntityId: legalEntity.id,
            branchId: dto.branchId,
            customerId: customer.id,
            membershipContractId: contract.id,
            invoiceType: 'MEMBERSHIP',
            draftNumber,
            status: 'DRAFT',
            paymentStatus: 'UNPAID',
            issueDate: startDate,
            serviceStartDate: startDate,
            serviceEndDate: endDate,
            dueDate: startDate,
            currency: organization.baseCurrency,
            subtotalPaise: subtotal,
            discountPaise: 0n,
            taxTotalPaise: taxTotal,
            grandTotalPaise: grandTotal,
            paidPaise: 0n,
            creditedPaise: 0n,
            outstandingPaise: grandTotal,
            createdByUserId: actorUserId,
            lines: { create: invLines },
          },
          select: { id: true, draftNumber: true, grandTotalPaise: true },
        });
      }

      return { contract, draftInvoice };
    });

    await this.auditService.record({
      organizationId: organization.id,
      branchId: dto.branchId,
      actorUserId,
      action: 'MEMBERSHIP_CONTRACT_CREATED',
      resourceType: 'MEMBERSHIP_CONTRACT',
      resourceId: created.contract.id,
      metadata: {
        contractNumber: created.contract.contractNumber,
        draftInvoiceId: created.draftInvoice?.id ?? null,
      },
    });

    const cur = organization.baseCurrency;
    const exp = organization.currencyExponent;
    return {
      contract: {
        id: created.contract.id,
        organizationId: created.contract.organizationId,
        legalEntityId: created.contract.legalEntityId,
        branchId: created.contract.branchId,
        customerId: created.contract.customerId,
        planId: created.contract.planId,
        contractNumber: created.contract.contractNumber,
        planNameSnapshot: created.contract.planNameSnapshot,
        planKindSnapshot: created.contract.planKindSnapshot,
        status: created.contract.status,
        paymentStatusSnapshot: created.contract.paymentStatusSnapshot,
        allowPartialActivationSnapshot: created.contract.allowPartialActivationSnapshot,
        recognitionPolicySnapshot: created.contract.recognitionPolicySnapshot,
        customer: created.contract.customer,
        branch: created.contract.branch,
        priceSnapshot: toMoney(created.contract.priceSnapshotPaise, cur, exp),
        registrationFeeSnapshot: toMoney(
          created.contract.registrationFeeSnapshotPaise,
          cur,
          exp,
        ),
        startDate: formatDateIso(created.contract.startDate),
        endDate: formatDateIso(created.contract.endDate),
      },
      draftInvoice: created.draftInvoice
        ? {
            id: created.draftInvoice.id,
            draftNumber: created.draftInvoice.draftNumber,
            grandTotal: toMoney(created.draftInvoice.grandTotalPaise, cur, exp),
          }
        : null,
    };
  }

  async listMembershipContracts(
    organizationId: string,
    filters: { legalEntityId?: string; branchId?: string; status?: string },
    ownerCtx?: OwnerResolvedContext,
  ) {
    const { organization, legalEntity } = await this.setupService.resolveEntity(
      organizationId,
      filters.legalEntityId,
    );
    const branchId = ownerCtx
      ? resolveEffectiveBranchFilter(ownerCtx, filters.branchId, true)
      : filters.branchId;

    const contracts = await this.prisma.membershipContract.findMany({
      where: {
        legalEntityId: legalEntity.id,
        ...(branchId ? { branchId } : {}),
        ...(filters.status
          ? { status: filters.status as Prisma.EnumMembershipContractStatusFilter }
          : {}),
      },
      include: {
        customer: { select: { id: true, customerCode: true, fullName: true, phone: true } },
        branch: { select: { id: true, code: true, name: true } },
        invoices: {
          select: {
            id: true,
            draftNumber: true,
            invoiceNumber: true,
            status: true,
            paymentStatus: true,
            grandTotalPaise: true,
            outstandingPaise: true,
          },
        },
      },
      orderBy: [{ startDate: 'desc' }, { createdAt: 'desc' }],
      take: 200,
    });

    const cur = organization.baseCurrency;
    const exp = organization.currencyExponent;
    return contracts.map((c) => ({
      id: c.id,
      contractNumber: c.contractNumber,
      planName: c.planNameSnapshot,
      planKind: c.planKindSnapshot,
      recognitionPolicy: c.recognitionPolicySnapshot,
      allowPartialActivation: c.allowPartialActivationSnapshot,
      price: toMoney(c.priceSnapshotPaise, cur, exp),
      startDate: formatDateIso(c.startDate),
      endDate: formatDateIso(c.endDate),
      status: c.status,
      paymentStatus: c.paymentStatusSnapshot,
      customer: c.customer,
      branch: c.branch,
      invoices: c.invoices.map((i) => ({
        id: i.id,
        number: i.invoiceNumber ?? i.draftNumber,
        status: i.status,
        paymentStatus: i.paymentStatus,
        grandTotal: toMoney(i.grandTotalPaise, cur, exp),
        outstanding: toMoney(i.outstandingPaise, cur, exp),
      })),
    }));
  }

  /**
   * Synchronizes MembershipContract activation & payment status inside transaction
   * when an invoice is paid, credited, or cancelled.
   */
  async syncContractActivationFromInvoicesTx(
    tx: Prisma.TransactionClient,
    contractId: string | null,
  ) {
    if (!contractId) return;
    const contract = await tx.membershipContract.findUnique({
      where: { id: contractId },
      include: {
        customer: { select: { id: true, linkedUserId: true } },
        branch: { select: { id: true, directoryGymId: true } },
        invoices: { where: { status: { not: 'CANCELLED' } } },
      },
    });
    if (
      !contract ||
      contract.status === 'CANCELLED' ||
      contract.status === 'FROZEN' ||
      contract.status === 'SUSPENDED' ||
      contract.status === 'EXPIRED'
    ) {
      if (
        contract &&
        (contract.status === 'FROZEN' || contract.status === 'SUSPENDED')
      ) {
        const totalBilled = contract.invoices.reduce((a, i) => a + i.grandTotalPaise, 0n);
        const totalSettled = contract.invoices.reduce(
          (a, i) => a + i.paidPaise + i.creditedPaise,
          0n,
        );
        const nextPay: InvoicePaymentStatus =
          totalBilled > 0n && totalSettled >= totalBilled
            ? 'PAID'
            : totalSettled > 0n
              ? 'PARTIALLY_PAID'
              : 'UNPAID';
        await tx.membershipContract.update({
          where: { id: contract.id },
          data: { paymentStatusSnapshot: nextPay },
        });
      }
      return;
    }

    const totalBilled = contract.invoices.reduce((a, i) => a + i.grandTotalPaise, 0n);
    const totalSettled = contract.invoices.reduce(
      (a, i) => a + i.paidPaise + i.creditedPaise,
      0n,
    );

    let nextPayStatus: InvoicePaymentStatus = 'UNPAID';
    let nextStatus: MembershipContractStatus = contract.status;

    if (totalBilled > 0n) {
      if (totalSettled >= totalBilled) {
        nextPayStatus = 'PAID';
        nextStatus = 'ACTIVE';
      } else if (totalSettled > 0n) {
        nextPayStatus = 'PARTIALLY_PAID';
        nextStatus = contract.allowPartialActivationSnapshot
          ? 'ACTIVE'
          : 'PENDING_PAYMENT';
      } else {
        nextPayStatus = 'UNPAID';
        nextStatus = 'PENDING_PAYMENT';
      }
    }

    let linkedGymMembershipId = contract.linkedGymMembershipId;
    if (
      nextStatus === 'ACTIVE' &&
      contract.customer.linkedUserId &&
      contract.branch.directoryGymId
    ) {
      const gm = await tx.gymMembership.upsert({
        where: {
          userId_gymId: {
            userId: contract.customer.linkedUserId,
            gymId: contract.branch.directoryGymId,
          },
        },
        create: {
          userId: contract.customer.linkedUserId,
          gymId: contract.branch.directoryGymId,
          status: 'ACTIVE',
          planName: contract.planNameSnapshot,
          monthlyFeeInr: Number(contract.priceSnapshotPaise / 100n),
          expiresAt: contract.endDate,
        },
        update: {
          status: 'ACTIVE',
          planName: contract.planNameSnapshot,
          expiresAt: contract.endDate,
        },
      });
      linkedGymMembershipId = gm.id;
    }

    const becameActive =
      contract.status !== 'ACTIVE' && nextStatus === 'ACTIVE';

    await tx.membershipContract.update({
      where: { id: contract.id },
      data: {
        status: nextStatus,
        paymentStatusSnapshot: nextPayStatus,
        linkedGymMembershipId,
        ...(becameActive && !contract.activatedAt ? { activatedAt: new Date() } : {}),
      },
    });

    if (becameActive) {
      await tx.membershipEvent.create({
        data: {
          organizationId: contract.organizationId,
          contractId: contract.id,
          eventType: nextPayStatus === 'PAID' ? 'ACTIVATED' : 'PARTIAL_ACTIVATED',
          fromStatus: contract.status,
          toStatus: 'ACTIVE',
          effectiveDate: new Date(),
          description: `Contract activated from invoice settlement (${nextPayStatus}).`,
          actorUserId: contract.createdByUserId,
        },
      });
    }
  }
}
