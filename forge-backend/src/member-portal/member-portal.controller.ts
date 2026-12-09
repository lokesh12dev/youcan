import * as crypto from 'crypto';
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  Header,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { Response } from 'express';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { AuthenticatedUser, CurrentUser, Roles } from '../auth/decorators';
import { OwnerAuditService } from '../owner/audit/owner-audit.service';
import { RedeemDocumentAccessDto } from '../owner/communication/communication.dto';
import { InstagramOAuthIdentityService } from '../owner/communication/instagram-oauth-identity.service';
import { BillingService } from '../owner/finance/billing.service';
import {
  addDaysUtc,
  formatDateIso,
  parseIsoDateStrict,
  toMoney,
} from '../owner/finance/finance.helpers';
import { AttendanceAccessService } from '../owner/operations/attendance-access.service';
import {
  AcceptMembershipInvitationDto,
  MemberFreezeRequestDto,
  MemberRenewalRequestDto,
} from '../owner/operations/phase4.dto';
import { PrismaService } from '../prisma/prisma.service';

export class RespondToAppointmentDto {
  @IsIn(['CONFIRM', 'CANCEL'])
  action!: 'CONFIRM' | 'CANCEL';

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

/**
 * Strict Self-Scoped Member Membership Portal (`/api/v1/member/subscriptions`).
 * Global JwtAuthGuard enforced. Uses req.user.userId strictly; never allows cross-user reads/writes.
 */
@Controller('member/subscriptions')
export class MemberPortalController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly attendanceService: AttendanceAccessService,
    private readonly billingService: BillingService,
    private readonly auditService: OwnerAuditService,
    private readonly instagramOAuthService: InstagramOAuthIdentityService,
  ) {}

  private async getLinkedCustomersForUser(userId: string) {
    return this.prisma.customer.findMany({
      where: { linkedUserId: userId, status: 'ACTIVE' },
      include: {
        organization: {
          select: {
            id: true,
            name: true,
            baseCurrency: true,
            currencyExponent: true,
            legalBusinessName: true,
          },
        },
        homeBranch: { select: { id: true, code: true, name: true } },
        assignedTrainer: { select: { id: true, name: true } },
      },
    });
  }

  @Get('overview')
  async getMemberOverview(@CurrentUser() user: AuthenticatedUser) {
    const customers = await this.getLinkedCustomersForUser(user.userId);
    if (customers.length === 0) {
      return {
        linked: false,
        customers: [],
        activeMemberships: [],
        historicalMemberships: [],
        invoices: [],
        payments: [],
        attendanceHistory: [],
        ptPackages: [],
        ptAppointments: [],
      };
    }

    const customerIds = customers.map((c) => c.id);

    const [
      contracts,
      beneficiaries,
      invoices,
      payments,
      attendance,
      ptContracts,
      ptAppointments,
    ] = await Promise.all([
      this.prisma.membershipContract.findMany({
        where: { customerId: { in: customerIds } },
        include: {
          organization: true,
          branch: { select: { id: true, code: true, name: true } },
          freezes: { orderBy: { createdAt: 'desc' }, take: 5 },
        },
        orderBy: [{ endDate: 'desc' }, { createdAt: 'desc' }],
      }),
      this.prisma.membershipBeneficiary.findMany({
        where: { customerId: { in: customerIds }, status: 'ACTIVE' },
        include: {
          contract: {
            include: {
              organization: true,
              branch: { select: { id: true, code: true, name: true } },
              freezes: { orderBy: { createdAt: 'desc' }, take: 5 },
            },
          },
        },
      }),
      this.prisma.invoice.findMany({
        where: { customerId: { in: customerIds }, status: { not: 'DRAFT' } },
        include: { organization: true, branch: { select: { id: true, name: true } } },
        orderBy: { issueDate: 'desc' },
        take: 40,
      }),
      this.prisma.payment.findMany({
        where: { customerId: { in: customerIds }, status: 'POSTED' },
        include: {
          organization: true,
          receipt: true,
          branch: { select: { id: true, name: true } },
        },
        orderBy: { paymentDate: 'desc' },
        take: 40,
      }),
      this.prisma.memberAttendanceCheckin.findMany({
        where: { customerId: { in: customerIds } },
        include: { branch: { select: { id: true, name: true } } },
        orderBy: { checkinAt: 'desc' },
        take: 30,
      }),
      this.prisma.trainingPackageContract.findMany({
        where: { customerId: { in: customerIds } },
        include: {
          organization: true,
          assignedTrainer: { select: { id: true, name: true } },
          branch: { select: { id: true, name: true } },
          ledgerEntries: true,
        },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.trainingAppointment.findMany({
        where: { customerId: { in: customerIds } },
        include: {
          trainer: { select: { id: true, name: true } },
          branch: { select: { id: true, name: true } },
          packageContract: { select: { id: true, contractNumber: true, packageNameSnapshot: true } },
        },
        orderBy: { scheduledStartAt: 'desc' },
        take: 25,
      }),
    ]);

    const contractMap = new Map<string, (typeof contracts)[number]>();
    for (const c of contracts) contractMap.set(c.id, c);
    for (const b of beneficiaries) {
      if (!contractMap.has(b.contract.id)) contractMap.set(b.contract.id, b.contract);
    }

    const allContracts = Array.from(contractMap.values()).map((c) => {
      const cur = c.organization.baseCurrency;
      const exp = c.organization.currencyExponent;
      return {
        id: c.id,
        organizationId: c.organizationId,
        organizationName: c.organization.name,
        customerId: c.customerId,
        contractNumber: c.contractNumber,
        planName: c.planNameSnapshot,
        planKind: c.planKindSnapshot,
        status: c.status,
        paymentStatus: c.paymentStatusSnapshot,
        startDate: formatDateIso(c.startDate),
        endDate: formatDateIso(c.endDate),
        freezeAllowed: c.freezeAllowedSnapshot,
        maxFreezeDays: c.maxFreezeDaysSnapshot,
        totalFrozenDays: c.totalFrozenDays,
        price: toMoney(c.priceSnapshotPaise, cur, exp),
        branch: c.branch,
        recentFreezes: c.freezes.map((f) => ({
          id: f.id,
          status: f.status,
          startDate: formatDateIso(f.startDate),
          plannedEndDate: formatDateIso(f.plannedEndDate),
          reason: f.reason,
        })),
      };
    });

    return {
      linked: true,
      customers: customers.map((c) => ({
        id: c.id,
        organizationId: c.organizationId,
        organizationName: c.organization.name,
        customerCode: c.customerCode,
        fullName: c.fullName,
        homeBranch: c.homeBranch,
        assignedTrainer: c.assignedTrainer,
      })),
      activeMemberships: allContracts.filter((c) =>
        ['ACTIVE', 'FROZEN', 'PENDING_PAYMENT', 'PENDING_ACTIVATION'].includes(c.status),
      ),
      historicalMemberships: allContracts.filter((c) =>
        ['EXPIRED', 'CANCELLED', 'SUSPENDED'].includes(c.status),
      ),
      invoices: invoices.map((inv) => ({
        id: inv.id,
        organizationId: inv.organizationId,
        number: inv.invoiceNumber ?? inv.draftNumber,
        status: inv.status,
        paymentStatus: inv.paymentStatus,
        issueDate: formatDateIso(inv.issueDate),
        dueDate: formatDateIso(inv.dueDate),
        branchName: inv.branch.name,
        grandTotal: toMoney(
          inv.grandTotalPaise,
          inv.organization.baseCurrency,
          inv.organization.currencyExponent,
        ),
        outstanding: toMoney(
          inv.outstandingPaise,
          inv.organization.baseCurrency,
          inv.organization.currencyExponent,
        ),
        upiUriSnapshot: inv.upiUriSnapshot,
      })),
      payments: payments.map((p) => ({
        id: p.id,
        organizationId: p.organizationId,
        paymentNumber: p.paymentNumber,
        receiptNumber: p.receipt?.receiptNumber ?? null,
        paymentDate: formatDateIso(p.paymentDate),
        method: p.paymentMethod,
        branchName: p.branch.name,
        amount: toMoney(
          p.amountPaise,
          p.organization.baseCurrency,
          p.organization.currencyExponent,
        ),
      })),
      attendanceHistory: attendance.map((a) => ({
        id: a.id,
        branchName: a.branch.name,
        accessDecision: a.accessDecision,
        denialReason: a.denialReason,
        status: a.status,
        checkinAt: a.checkinAt.toISOString(),
        checkoutAt: a.checkoutAt?.toISOString() ?? null,
      })),
      ptPackages: ptContracts.map((ptc) => {
        const remaining = ptc.ledgerEntries.reduce((s, e) => s + e.sessionsDelta, 0);
        const reserved = ptc.ledgerEntries.reduce((s, e) => s + e.reservedDelta, 0);
        return {
          id: ptc.id,
          contractNumber: ptc.contractNumber,
          packageName: ptc.packageNameSnapshot,
          status: ptc.status,
          totalSessions: ptc.totalSessions,
          remainingSessions: remaining,
          reservedSessions: reserved,
          availableSessions: remaining - reserved,
          expiryDate: formatDateIso(ptc.expiryDate),
          assignedTrainer: ptc.assignedTrainer,
          branchName: ptc.branch.name,
        };
      }),
      ptAppointments: ptAppointments.map((a) => ({
        id: a.id,
        status: a.status,
        scheduledStartAt: a.scheduledStartAt.toISOString(),
        scheduledEndAt: a.scheduledEndAt.toISOString(),
        trainerName: a.trainer.name,
        branchName: a.branch.name,
        packageName: a.packageContract?.packageNameSnapshot ?? null,
      })),
    };
  }

  @Roles('CLIENT')
  @Get('appointments/next')
  async getNextAppointment(@CurrentUser() user: AuthenticatedUser) {
    const activeCustomer = { linkedUserId: user.userId, status: 'ACTIVE' as const };
    const appointment = await this.prisma.trainingAppointment.findFirst({
      where: {
        customer: activeCustomer,
        status: { in: ['SCHEDULED', 'CONFIRMED', 'CHECKED_IN'] },
        scheduledEndAt: { gt: new Date() },
      },
      orderBy: [{ scheduledStartAt: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        status: true,
        scheduledStartAt: true,
        scheduledEndAt: true,
        trainer: { select: { name: true } },
        branch: { select: { name: true } },
      },
    });
    if (!appointment) {
      const customer = await this.prisma.customer.findFirst({
        where: activeCustomer,
        select: { id: true },
      });
      return { linked: customer !== null, appointment: null };
    }
    return {
      linked: true,
      appointment: {
        id: appointment.id,
        status: appointment.status,
        scheduledStartAt: appointment.scheduledStartAt.toISOString(),
        scheduledEndAt: appointment.scheduledEndAt.toISOString(),
        trainerName: appointment.trainer.name,
        branchName: appointment.branch.name,
      },
    };
  }

  @Roles('CLIENT')
  @Patch('appointments/:id/respond')
  async respondToAppointment(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') appointmentId: string,
    @Body() dto: RespondToAppointmentDto,
  ) {
    const appointment = await this.prisma.trainingAppointment.findFirst({
      where: {
        id: appointmentId,
        customer: { linkedUserId: user.userId, status: 'ACTIVE' },
      },
      select: {
        id: true,
        status: true,
        scheduledStartAt: true,
        scheduledEndAt: true,
        trainer: { select: { name: true } },
        branch: { select: { name: true } },
      },
    });
    // Uniform 404: another member's appointment id must not leak existence.
    if (!appointment) {
      throw new NotFoundException('Appointment not found');
    }

    const now = new Date();
    if (dto.action === 'CONFIRM') {
      if (appointment.status === 'CONFIRMED') {
        return this.toAppointmentResponse(appointment);
      }
      if (appointment.status !== 'SCHEDULED') {
        throw new ConflictException(
          `Only a scheduled appointment can be confirmed (current status: ${appointment.status}).`,
        );
      }
      const updated = await this.prisma.trainingAppointment.update({
        where: { id: appointment.id },
        data: { status: 'CONFIRMED' },
        select: {
          id: true,
          status: true,
          scheduledStartAt: true,
          scheduledEndAt: true,
          trainer: { select: { name: true } },
          branch: { select: { name: true } },
        },
      });
      return this.toAppointmentResponse(updated);
    }

    // CANCEL
    if (appointment.status !== 'SCHEDULED' && appointment.status !== 'CONFIRMED') {
      throw new ConflictException(
        `This appointment can no longer be cancelled (current status: ${appointment.status}).`,
      );
    }
    if (appointment.scheduledEndAt <= now) {
      throw new BadRequestException('This appointment has already ended.');
    }
    const reason = dto.reason?.trim() || null;
    const updated = await this.prisma.trainingAppointment.update({
      where: { id: appointment.id },
      data: {
        status: 'CANCELLED_BY_MEMBER',
        cancelledAt: now,
        cancellationReason: reason,
      },
      select: {
        id: true,
        status: true,
        scheduledStartAt: true,
        scheduledEndAt: true,
        trainer: { select: { name: true } },
        branch: { select: { name: true } },
      },
    });
    return this.toAppointmentResponse(updated);
  }

  private toAppointmentResponse(appointment: {
    id: string;
    status: string;
    scheduledStartAt: Date;
    scheduledEndAt: Date;
    trainer: { name: string };
    branch: { name: string };
  }) {
    return {
      id: appointment.id,
      status: appointment.status,
      scheduledStartAt: appointment.scheduledStartAt.toISOString(),
      scheduledEndAt: appointment.scheduledEndAt.toISOString(),
      trainerName: appointment.trainer.name,
      branchName: appointment.branch.name,
    };
  }

  @Get('card')
  async getDigitalCard(
    @CurrentUser() user: AuthenticatedUser,
    @Query('organizationId') organizationId?: string,
  ) {
    const customers = await this.getLinkedCustomersForUser(user.userId);
    const target = organizationId
      ? customers.find((c) => c.organizationId === organizationId)
      : customers[0];

    if (!target) {
      throw new NotFoundException('No linked gym customer profile found for your account.');
    }

    const tokenData = await this.attendanceService.issueAccessToken(
      target.organizationId,
      user.userId,
      target.id,
      { branchId: target.homeBranchId ?? undefined, ttlMinutes: 10 },
    );
    return {
      organizationName: target.organization.name,
      customerCode: target.customerCode,
      memberName: target.fullName,
      homeBranchName: target.homeBranch?.name ?? null,
      ...tokenData,
    };
  }

  @Get('invoices/:invoiceId/pdf')
  @Header('Content-Type', 'application/pdf')
  async downloadOwnInvoicePdf(
    @CurrentUser() user: AuthenticatedUser,
    @Param('invoiceId') invoiceId: string,
    @Res() res: Response,
  ) {
    const inv = await this.prisma.invoice.findUnique({
      where: { id: invoiceId },
      include: { customer: { select: { linkedUserId: true } } },
    });
    if (!inv) throw new NotFoundException('Invoice not found.');
    if (inv.customer.linkedUserId !== user.userId) {
      throw new ForbiddenException('You can only access your own membership invoices.');
    }
    const { fileName, buffer } = await this.billingService.getInvoicePdf(
      inv.organizationId,
      inv.id,
    );
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.send(buffer);
  }

  @Get('payments/:paymentId/receipt.pdf')
  @Header('Content-Type', 'application/pdf')
  async downloadOwnReceiptPdf(
    @CurrentUser() user: AuthenticatedUser,
    @Param('paymentId') paymentId: string,
    @Res() res: Response,
  ) {
    const pay = await this.prisma.payment.findUnique({
      where: { id: paymentId },
      include: { customer: { select: { linkedUserId: true } } },
    });
    if (!pay) throw new NotFoundException('Payment not found.');
    if (pay.customer.linkedUserId !== user.userId) {
      throw new ForbiddenException('You can only access your own payment receipts.');
    }
    const { fileName, buffer } = await this.billingService.getReceiptPdf(
      pay.organizationId,
      pay.id,
    );
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.send(buffer);
  }

  /**
   * Explicit cryptographically validated invite-token linking (never auto-links by phone/email).
   */
  @Post('accept-invite')
  async acceptInvite(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: AcceptMembershipInvitationDto,
  ) {
    const tokenHash = crypto
      .createHash('sha256')
      .update(dto.token.trim())
      .digest('hex');

    const res = await this.prisma.$transaction(async (tx) => {
      const inv = await tx.membershipInvitation.findUnique({
        where: { tokenHash },
        include: {
          customer: true,
          organization: { select: { id: true, name: true } },
        },
      });
      if (!inv) throw new NotFoundException('Invitation token is invalid.');
      if (inv.status !== 'PENDING') {
        throw new ConflictException(`Invitation has already been ${inv.status}.`);
      }
      if (inv.expiresAt.getTime() < Date.now()) {
        await tx.membershipInvitation.update({
          where: { id: inv.id },
          data: { status: 'EXPIRED' },
        });
        throw new ConflictException('Invitation token has expired.');
      }

      const existingLink = await tx.customer.findFirst({
        where: {
          organizationId: inv.organizationId,
          linkedUserId: user.userId,
          id: { not: inv.customerId },
        },
      });
      if (existingLink) {
        throw new ConflictException(
          'Your FORGE account is already linked to another member profile in this gym.',
        );
      }
      if (inv.customer.linkedUserId && inv.customer.linkedUserId !== user.userId) {
        throw new ConflictException(
          'This member profile is already linked to another FORGE user.',
        );
      }

      await tx.customer.update({
        where: { id: inv.customerId },
        data: { linkedUserId: user.userId },
      });

      await tx.membershipInvitation.update({
        where: { id: inv.id },
        data: {
          status: 'ACCEPTED',
          acceptedByUserId: user.userId,
          acceptedAt: new Date(),
        },
      });

      const activeContracts = await tx.membershipContract.findMany({
        where: { customerId: inv.customerId, status: { in: ['ACTIVE', 'PENDING_PAYMENT'] } },
        include: { branch: { select: { directoryGymId: true } } },
      });

      for (const c of activeContracts) {
        await tx.membershipEvent.create({
          data: {
            organizationId: inv.organizationId,
            contractId: c.id,
            eventType: 'LINKED_PORTAL_USER',
            effectiveDate: new Date(),
            description: `Member account ${user.email ?? user.userId} linked via secure invitation.`,
            actorUserId: user.userId,
          },
        });
        if (c.status === 'ACTIVE' && c.branch.directoryGymId) {
          const gm = await tx.gymMembership.upsert({
            where: {
              userId_gymId: { userId: user.userId, gymId: c.branch.directoryGymId },
            },
            create: {
              userId: user.userId,
              gymId: c.branch.directoryGymId,
              status: 'ACTIVE',
              planName: c.planNameSnapshot,
              monthlyFeeInr: Number(c.priceSnapshotPaise / 100n),
              expiresAt: c.endDate,
            },
            update: {
              status: 'ACTIVE',
              planName: c.planNameSnapshot,
              expiresAt: c.endDate,
            },
          });
          await tx.membershipContract.update({
            where: { id: c.id },
            data: { linkedGymMembershipId: gm.id },
          });
        }
      }

      return {
        linked: true,
        organizationId: inv.organizationId,
        organizationName: inv.organization.name,
        customerId: inv.customerId,
        customerCode: inv.customer.customerCode,
        customerName: inv.customer.fullName,
      };
    });

    await this.auditService.record({
      organizationId: res.organizationId,
      actorUserId: user.userId,
      action: 'MEMBER_PORTAL_INVITE_ACCEPTED',
      resourceType: 'CUSTOMER',
      resourceId: res.customerId,
      metadata: { linkedUserId: user.userId },
    });

    return res;
  }

  /**
   * Member self-service freeze request (enters REQUESTED state for gym staff approval).
   */
  @Post(':contractId/request-freeze')
  async requestFreeze(
    @CurrentUser() user: AuthenticatedUser,
    @Param('contractId') contractId: string,
    @Body() dto: MemberFreezeRequestDto,
  ) {
    const startDate = parseIsoDateStrict(dto.startDate);
    const plannedEndDate = parseIsoDateStrict(dto.plannedEndDate);
    if (plannedEndDate < startDate) {
      throw new BadRequestException('plannedEndDate must be >= startDate.');
    }

    const contract = await this.prisma.membershipContract.findFirst({
      where: {
        id: contractId,
        customer: { linkedUserId: user.userId },
      },
    });
    if (!contract) {
      throw new ForbiddenException('Membership contract not found on your account.');
    }
    if (contract.status !== 'ACTIVE') {
      throw new ConflictException(`Cannot request freeze when contract is ${contract.status}.`);
    }
    if (!contract.freezeAllowedSnapshot) {
      throw new BadRequestException('Plan rules do not permit freezing.');
    }

    const freezeReq = await this.prisma.membershipFreeze.create({
      data: {
        organizationId: contract.organizationId,
        contractId: contract.id,
        status: 'REQUESTED',
        startDate,
        plannedEndDate,
        pauseRevenueRecognition: true,
        reason: dto.reason.trim(),
        requestedByCustomer: true,
      },
    });

    await this.auditService.record({
      organizationId: contract.organizationId,
      branchId: contract.branchId,
      actorUserId: user.userId,
      action: 'MEMBER_FREEZE_REQUESTED',
      resourceType: 'MEMBERSHIP_FREEZE',
      resourceId: freezeReq.id,
      metadata: {
        contractId: contract.id,
        startDate: dto.startDate,
        plannedEndDate: dto.plannedEndDate,
      },
    });

    return {
      id: freezeReq.id,
      contractId: freezeReq.contractId,
      status: freezeReq.status,
      startDate: formatDateIso(freezeReq.startDate),
      plannedEndDate: formatDateIso(freezeReq.plannedEndDate),
      reason: freezeReq.reason,
      requestedByCustomer: freezeReq.requestedByCustomer,
    };
  }

  /**
   * Member renewal intent notification for staff/counter billing follow-up.
   */
  @Post(':contractId/request-renewal')
  async requestRenewal(
    @CurrentUser() user: AuthenticatedUser,
    @Param('contractId') contractId: string,
    @Body() dto: MemberRenewalRequestDto,
  ) {
    const contract = await this.prisma.membershipContract.findFirst({
      where: {
        id: contractId,
        customer: { linkedUserId: user.userId },
      },
      include: { customer: true },
    });
    if (!contract) {
      throw new ForbiddenException('Membership contract not found on your account.');
    }

    const nextExpiry = addDaysUtc(contract.endDate, 1);
    await this.prisma.membershipEvent.create({
      data: {
        organizationId: contract.organizationId,
        contractId: contract.id,
        eventType: 'CREATED',
        effectiveDate: nextExpiry,
        description: `Member submitted self-service renewal intent via FORGE portal (requestedPlanId=${dto.planId ?? contract.planId}).`,
        actorUserId: user.userId,
      },
    });

    await this.auditService.record({
      organizationId: contract.organizationId,
      branchId: contract.branchId,
      actorUserId: user.userId,
      action: 'MEMBER_RENEWAL_INTENT_SUBMITTED',
      resourceType: 'MEMBERSHIP_CONTRACT',
      resourceId: contract.id,
      metadata: { requestedPlanId: dto.planId ?? contract.planId },
    });

    return {
      submitted: true,
      contractId: contract.id,
      contractNumber: contract.contractNumber,
      suggestedRenewalStartDate: formatDateIso(nextExpiry),
    };
  }

  @Post('document-access/redeem')
  redeemDocumentAccess(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: RedeemDocumentAccessDto,
  ) {
    return this.instagramOAuthService.redeemDocumentAccessForMember(
      user.userId,
      dto.token,
    );
  }
}
