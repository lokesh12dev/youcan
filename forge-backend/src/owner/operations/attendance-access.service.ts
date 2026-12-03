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
  CheckinMethod,
  CheckinStatus,
  Prisma,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { OwnerAuditService } from '../audit/owner-audit.service';
import {
  assertBranchInEntityTx,
  formatDateIso,
  parseIsoDateStrict,
  resolveEffectiveBranchFilter,
} from '../finance/finance.helpers';
import { generateQrCode } from '../finance/qr-svg.util';
import { OwnerResolvedContext } from '../rbac/owner-rbac.decorator';
import { MembershipAccessService } from './membership-access.service';
import {
  CorrectAttendanceDto,
  IssueAccessTokenDto,
  ManualCheckinDto,
  QrCheckinDto,
} from './phase4.dto';

@Injectable()
export class AttendanceAccessService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly membershipAccess: MembershipAccessService,
    private readonly auditService: OwnerAuditService,
  ) {}

  /**
   * Issues a short-lived opaque QR membership card token (`FORGE:CARD:V1:...`).
   * Stores only SHA-256 hash in PostgreSQL; contains zero PII or health metrics.
   */
  async issueAccessToken(
    organizationId: string,
    actorUserId: string | null,
    customerId: string,
    dto: IssueAccessTokenDto,
  ) {
    const res = await this.prisma.$transaction(async (tx) => {
      const customer = await tx.customer.findFirst({
        where: { id: customerId, organizationId },
      });
      if (!customer) throw new NotFoundException('Customer not found.');

      const evalRes = await this.membershipAccess.evaluateCustomerAccessTx(tx, {
        organizationId,
        customerId: customer.id,
        branchId: dto.branchId ?? customer.homeBranchId ?? undefined,
      });

      if (evalRes.decision !== 'ALLOWED' || !evalRes.matchedContractId) {
        throw new ForbiddenException(
          `Cannot issue active QR pass: ${evalRes.reasonDetail}`,
        );
      }

      const rawSecret = crypto.randomBytes(20).toString('base64url');
      const qrPayload = `FORGE:CARD:V1:${rawSecret}`;
      const tokenHash = crypto.createHash('sha256').update(qrPayload).digest('hex');
      const shortCode = rawSecret.slice(0, 8).toUpperCase();
      const ttlMins = dto.ttlMinutes ?? 5;
      const expiresAt = new Date(Date.now() + ttlMins * 60000);

      // Revoke older active tokens on this contract so stale screenshots expire promptly
      await tx.membershipAccessToken.updateMany({
        where: {
          contractId: evalRes.matchedContractId,
          customerId: customer.id,
          status: 'ACTIVE',
        },
        data: { status: 'REVOKED' },
      });

      const tok = await tx.membershipAccessToken.create({
        data: {
          organizationId,
          customerId: customer.id,
          contractId: evalRes.matchedContractId,
          branchId: dto.branchId ?? customer.homeBranchId ?? null,
          tokenHash,
          shortCode,
          expiresAt,
          status: 'ACTIVE',
          issuedByUserId: actorUserId,
        },
      });

      const qr = generateQrCode(qrPayload);
      return {
        tokenId: tok.id,
        shortCode: tok.shortCode,
        qrPayload,
        qrSvg: qr.svg,
        qrSize: qr.size,
        qrModules: qr.modules,
        expiresAt: tok.expiresAt.toISOString(),
        contractId: evalRes.matchedContractId,
        contractNumber: evalRes.matchedContractNumber,
        accessRole: evalRes.matchedRole,
        inGracePeriod: evalRes.inGracePeriod,
        expiryDate: evalRes.expiryDate,
      };
    });

    return res;
  }

  /**
   * Validates and consumes a short-lived single-use QR / shortCode access pass.
   * Token lifetime defaults to 5 min (reception) / 10 min (portal) and enforces
   * atomic SELECT ... FOR UPDATE single-use semantics (`ACTIVE -> USED`).
   */
  async checkInByQr(
    organizationId: string,
    actorUserId: string,
    dto: QrCheckinDto,
    ownerCtx?: OwnerResolvedContext,
  ) {
    if (ownerCtx) resolveEffectiveBranchFilter(ownerCtx, dto.branchId, false);
    const trimmed = dto.qrPayload.trim();
    const tokenHash = crypto.createHash('sha256').update(trimmed).digest('hex');

    const result = await this.prisma.$transaction(async (tx) => {
      const branch = await tx.branch.findFirst({
        where: { id: dto.branchId, organizationId },
      });
      if (!branch) throw new NotFoundException('Branch not found.');

      const lockedTokens = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM "MembershipAccessToken"
        WHERE "organizationId" = ${organizationId}
          AND ("tokenHash" = ${tokenHash} OR "shortCode" = ${trimmed.toUpperCase()})
        LIMIT 1
        FOR UPDATE
      `;
      if (lockedTokens.length === 0) {
        throw new NotFoundException('Unrecognized QR card or short code.');
      }

      const tokenRow = await tx.membershipAccessToken.findUniqueOrThrow({
        where: { id: lockedTokens[0].id },
        include: {
          customer: { select: { id: true, fullName: true, customerCode: true } },
        },
      });

      if (tokenRow.status === 'USED') {
        throw new ConflictException(
          'QR card pass has already been used (single-use replay rejected) — refresh Digital Card in FORGE app.',
        );
      }

      const isExpired =
        tokenRow.status === 'EXPIRED' || tokenRow.expiresAt.getTime() < Date.now();
      if (tokenRow.status === 'REVOKED' || isExpired) {
        if (isExpired && tokenRow.status === 'ACTIVE') {
          await tx.membershipAccessToken.update({
            where: { id: tokenRow.id },
            data: { status: 'EXPIRED' },
          });
        }
        const reasonCode =
          tokenRow.status === 'REVOKED' ? 'TOKEN_REVOKED' : 'TOKEN_EXPIRED';
        const denied = await tx.memberAttendanceCheckin.create({
          data: {
            organizationId,
            legalEntityId: branch.legalEntityId,
            branchId: branch.id,
            customerId: tokenRow.customerId,
            contractId: tokenRow.contractId,
            checkinMethod: 'QR_SCAN',
            accessDecision: 'DENIED',
            denialReason:
              tokenRow.status === 'REVOKED'
                ? 'Token status is REVOKED (superseded pass).'
                : 'QR card token expired — refresh pass in FORGE app.',
            status: 'DENIED',
            recordedByUserId: actorUserId,
          },
        });
        return {
          outcome: {
            allowed: false,
            accessDecision: 'DENIED' as const,
            reasonCode,
            reasonDetail: denied.denialReason!,
            customer: tokenRow.customer,
            checkin: denied,
          },
          branchId: branch.id,
        };
      }

      const outcome = await this.executeLockedCheckinTx(tx, organizationId, actorUserId, {
        branchId: branch.id,
        customerId: tokenRow.customerId,
        method: 'QR_SCAN',
      });

      await tx.membershipAccessToken.update({
        where: { id: tokenRow.id },
        data: {
          status: 'USED',
          usedAt: new Date(),
          usedByCheckinId: outcome.checkin.id,
        },
      });

      return { outcome, branchId: branch.id };
    });

    await this.auditService.record({
      organizationId,
      branchId: result.branchId,
      actorUserId,
      action:
        result.outcome.accessDecision === 'OVERRIDE_ALLOWED'
          ? 'ATTENDANCE_ACCESS_OVERRIDE'
          : result.outcome.allowed
            ? 'ATTENDANCE_CHECKIN_ALLOWED'
            : 'ATTENDANCE_CHECKIN_DENIED',
      resourceType: 'ATTENDANCE_CHECKIN',
      resourceId: result.outcome.checkin.id,
      metadata: {
        customerId: result.outcome.customer.id,
        decision: result.outcome.accessDecision,
        reasonCode: result.outcome.reasonCode,
        method: 'QR_SCAN',
      },
    });

    return result.outcome;
  }

  async checkInManual(
    organizationId: string,
    actorUserId: string,
    dto: ManualCheckinDto,
    ownerCtx?: OwnerResolvedContext,
  ) {
    if (ownerCtx) resolveEffectiveBranchFilter(ownerCtx, dto.branchId, false);

    if (
      dto.overrideReason &&
      ownerCtx &&
      !ownerCtx.permissions.includes('ACCESS_OVERRIDE')
    ) {
      throw new ForbiddenException(
        'ACCESS_OVERRIDE permission is required to override access rules.',
      );
    }

    return this.executeLockedCheckin(organizationId, actorUserId, dto);
  }

  private async executeLockedCheckin(
    organizationId: string,
    actorUserId: string,
    dto: ManualCheckinDto,
  ) {
    const branch = await this.prisma.branch.findFirst({
      where: { id: dto.branchId, organizationId },
    });
    if (!branch) throw new NotFoundException('Branch not found.');

    const outcome = await this.prisma.$transaction((tx) =>
      this.executeLockedCheckinTx(tx, organizationId, actorUserId, dto),
    );

    await this.auditService.record({
      organizationId,
      branchId: branch.id,
      actorUserId,
      action:
        outcome.accessDecision === 'OVERRIDE_ALLOWED'
          ? 'ATTENDANCE_ACCESS_OVERRIDE'
          : outcome.allowed
            ? 'ATTENDANCE_CHECKIN_ALLOWED'
            : 'ATTENDANCE_CHECKIN_DENIED',
      resourceType: 'ATTENDANCE_CHECKIN',
      resourceId: outcome.checkin.id,
      metadata: {
        customerId: outcome.customer.id,
        decision: outcome.accessDecision,
        reasonCode: outcome.reasonCode,
      },
    });

    return outcome;
  }

  private async executeLockedCheckinTx(
    tx: Prisma.TransactionClient,
    organizationId: string,
    actorUserId: string,
    dto: ManualCheckinDto,
  ) {
    const branch = await tx.branch.findFirst({
      where: { id: dto.branchId, organizationId },
    });
    if (!branch) throw new NotFoundException('Branch not found.');

    await assertBranchInEntityTx(tx, organizationId, branch.legalEntityId, branch.id);
    const lockedRows = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM "Customer"
      WHERE id = ${dto.customerId} AND "organizationId" = ${organizationId}
      FOR UPDATE
    `;
    if (lockedRows.length === 0) {
      throw new NotFoundException('Customer not found.');
    }

    const customer = await tx.customer.findUniqueOrThrow({
      where: { id: dto.customerId },
      select: { id: true, customerCode: true, fullName: true, phone: true },
    });

    const now = new Date();
    const cooldownCutoff = new Date(
      now.getTime() - branch.checkinCooldownMinutes * 60000,
    );
    const recentActive = await tx.memberAttendanceCheckin.findFirst({
      where: {
        organizationId,
        customerId: customer.id,
        status: 'ACTIVE_SESSION',
        accessDecision: { in: ['ALLOWED', 'OVERRIDE_ALLOWED'] },
        checkinAt: { gte: cooldownCutoff },
      },
      orderBy: { checkinAt: 'desc' },
    });
    if (recentActive) {
      throw new ConflictException(
        `Duplicate check-in blocked: member already checked in at ${recentActive.checkinAt.toISOString()} (${branch.checkinCooldownMinutes}-min cooldown).`,
      );
    }

    const evalRes = await this.membershipAccess.evaluateCustomerAccessTx(tx, {
      organizationId,
      customerId: customer.id,
      branchId: branch.id,
      asOfDate: now,
    });

    let ptFallbackAllowed = false;
    if (dto.ptAppointmentId) {
      const ptAppt = await tx.trainingAppointment.findFirst({
        where: {
          id: dto.ptAppointmentId,
          organizationId,
          customerId: customer.id,
          branchId: branch.id,
          status: 'SCHEDULED',
        },
      });
      if (ptAppt) {
        ptFallbackAllowed = true;
        await tx.trainingAppointment.update({
          where: { id: ptAppt.id },
          data: { status: 'CHECKED_IN' },
        });
      }
    }

    const isPermitted = evalRes.decision === 'ALLOWED' || ptFallbackAllowed;
    const hasOverride =
      !isPermitted && Boolean(dto.overrideReason && dto.overrideReason.trim().length >= 5);

    const finalDecision: AccessDecision = isPermitted
      ? 'ALLOWED'
      : hasOverride
        ? 'OVERRIDE_ALLOWED'
        : 'DENIED';
    const finalStatus: CheckinStatus =
      finalDecision === 'DENIED' ? 'DENIED' : 'ACTIVE_SESSION';
    const method: CheckinMethod = hasOverride
      ? 'OVERRIDE'
      : dto.method ?? 'MANUAL';

    const checkin = await tx.memberAttendanceCheckin.create({
      data: {
        organizationId,
        legalEntityId: branch.legalEntityId,
        branchId: branch.id,
        customerId: customer.id,
        contractId: evalRes.matchedContractId,
        ptAppointmentId: dto.ptAppointmentId ?? null,
        checkinMethod: method,
        accessDecision: finalDecision,
        denialReason:
          finalDecision === 'DENIED' ? evalRes.reasonDetail : null,
        overrideReason: hasOverride ? dto.overrideReason!.trim() : null,
        overrideByUserId: hasOverride ? actorUserId : null,
        checkinAt: now,
        status: finalStatus,
        recordedByUserId: actorUserId,
      },
    });

    return {
      allowed: finalDecision !== 'DENIED',
      accessDecision: finalDecision,
      reasonCode: isPermitted ? evalRes.reasonCode : hasOverride ? 'OVERRIDE' : evalRes.reasonCode,
      reasonDetail: isPermitted
        ? evalRes.reasonDetail
        : hasOverride
          ? `Access override granted: ${dto.overrideReason!.trim()}`
          : evalRes.reasonDetail,
      inGracePeriod: evalRes.inGracePeriod,
      customer,
      checkin,
    };
  }

  async checkOut(
    organizationId: string,
    actorUserId: string,
    checkinId: string,
    ownerCtx?: OwnerResolvedContext,
  ) {
    const existing = await this.prisma.memberAttendanceCheckin.findFirst({
      where: { id: checkinId, organizationId },
    });
    if (!existing) throw new NotFoundException('Check-in record not found.');
    if (ownerCtx) resolveEffectiveBranchFilter(ownerCtx, existing.branchId, false);
    if (existing.status !== 'ACTIVE_SESSION') {
      throw new ConflictException(`Cannot check out record in status ${existing.status}.`);
    }

    const updated = await this.prisma.memberAttendanceCheckin.update({
      where: { id: existing.id },
      data: { status: 'CHECKED_OUT', checkoutAt: new Date() },
    });

    await this.auditService.record({
      organizationId,
      branchId: existing.branchId,
      actorUserId,
      action: 'ATTENDANCE_CHECKOUT',
      resourceType: 'ATTENDANCE_CHECKIN',
      resourceId: existing.id,
    });
    return updated;
  }

  async correctAttendance(
    organizationId: string,
    actorUserId: string,
    checkinId: string,
    dto: CorrectAttendanceDto,
    ownerCtx?: OwnerResolvedContext,
  ) {
    const existing = await this.prisma.memberAttendanceCheckin.findFirst({
      where: { id: checkinId, organizationId },
    });
    if (!existing) throw new NotFoundException('Attendance check-in not found.');
    if (ownerCtx) resolveEffectiveBranchFilter(ownerCtx, existing.branchId, false);

    const prevSnapshot = {
      status: existing.status,
      checkoutAt: existing.checkoutAt?.toISOString() ?? null,
      contractId: existing.contractId,
    };

    const nextCheckout = dto.checkoutAtIso ? new Date(dto.checkoutAtIso) : existing.checkoutAt;
    if (nextCheckout && Number.isNaN(nextCheckout.getTime())) {
      throw new BadRequestException('Invalid checkoutAtIso timestamp.');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const nextStatus: CheckinStatus =
        dto.correctionType === 'STATUS_VOIDED'
          ? 'DENIED'
          : dto.correctionType === 'CHECKOUT_ADJUSTED'
            ? 'CHECKED_OUT'
            : existing.status;

      const u = await tx.memberAttendanceCheckin.update({
        where: { id: existing.id },
        data: {
          ...(dto.correctionType === 'CHECKOUT_ADJUSTED' && nextCheckout
            ? { checkoutAt: nextCheckout, status: 'CHECKED_OUT' }
            : {}),
          ...(dto.correctionType === 'STATUS_VOIDED'
            ? { status: 'DENIED', denialReason: `Voided: ${dto.reason.trim()}` }
            : {}),
          ...(dto.correctionType === 'CONTRACT_REBOUND' && dto.contractId
            ? { contractId: dto.contractId }
            : {}),
          status: nextStatus,
        },
      });

      const correction = await tx.attendanceCorrection.create({
        data: {
          organizationId,
          checkinId: existing.id,
          correctionType: dto.correctionType,
          previousValueJson: JSON.stringify(prevSnapshot),
          newValueJson: JSON.stringify({
            status: u.status,
            checkoutAt: u.checkoutAt?.toISOString() ?? null,
            contractId: u.contractId,
          }),
          reason: dto.reason.trim(),
          correctedByUserId: actorUserId,
        },
      });
      return { checkin: u, correction };
    });

    await this.auditService.record({
      organizationId,
      branchId: existing.branchId,
      actorUserId,
      action: 'ATTENDANCE_CORRECTED',
      resourceType: 'ATTENDANCE_CHECKIN',
      resourceId: existing.id,
      metadata: {
        correctionType: dto.correctionType,
        reason: dto.reason.trim(),
      },
    });
    return updated;
  }

  async listAttendanceAndOccupancy(
    organizationId: string,
    filters: { branchId?: string; date?: string },
    ownerCtx?: OwnerResolvedContext,
  ) {
    const branchId = ownerCtx
      ? resolveEffectiveBranchFilter(ownerCtx, filters.branchId, true)
      : filters.branchId;

    const targetIso = filters.date ?? formatDateIso(new Date());
    const targetDay = parseIsoDateStrict(targetIso);
    const dayEnd = new Date(targetDay.getTime() + 86400000);

    const [branches, recentCheckins, dayCheckins] = await Promise.all([
      this.prisma.branch.findMany({
        where: {
          organizationId,
          status: 'ACTIVE',
          ...(branchId ? { id: branchId } : {}),
        },
        orderBy: { name: 'asc' },
      }),
      this.prisma.memberAttendanceCheckin.findMany({
        where: {
          organizationId,
          ...(branchId ? { branchId } : {}),
          checkinAt: { gte: new Date(Date.now() - 24 * 3600000) },
        },
        include: {
          customer: { select: { id: true, customerCode: true, fullName: true, phone: true } },
          branch: { select: { id: true, code: true, name: true } },
          corrections: true,
        },
        orderBy: { checkinAt: 'desc' },
        take: 150,
      }),
      this.prisma.memberAttendanceCheckin.findMany({
        where: {
          organizationId,
          ...(branchId ? { branchId } : {}),
          checkinAt: { gte: targetDay, lt: dayEnd },
        },
        select: {
          branchId: true,
          accessDecision: true,
          status: true,
          checkinAt: true,
        },
      }),
    ]);

    const nowMs = Date.now();
    const branchOccupancy = await Promise.all(
      branches.map(async (b) => {
        const activeRows = await this.prisma.memberAttendanceCheckin.findMany({
          where: {
            branchId: b.id,
            status: 'ACTIVE_SESSION',
            accessDecision: { in: ['ALLOWED', 'OVERRIDE_ALLOWED'] },
          },
          select: { id: true, checkinAt: true },
        });
        const staleCutoff = nowMs - b.activeSessionStaleMinutes * 60000;
        const estimatedActiveInside = activeRows.filter(
          (r) => r.checkinAt.getTime() >= staleCutoff,
        ).length;
        const staleSessionsCount = activeRows.length - estimatedActiveInside;
        const maxCap = b.maxCapacity ?? null;
        const utilizationPct =
          maxCap && maxCap > 0
            ? Math.min(999, Math.round((estimatedActiveInside / maxCap) * 100))
            : null;

        return {
          branchId: b.id,
          branchCode: b.code,
          branchName: b.name,
          estimatedActiveInside,
          staleSessionsCount,
          activeSessionStaleMinutes: b.activeSessionStaleMinutes,
          maxCapacity: maxCap,
          utilizationPct,
          methodologyNote:
            'Estimated active floor count excludes open sessions older than stale threshold without checkout.',
        };
      }),
    );

    const hourlyCounts = Array.from({ length: 24 }, (_, hour) => ({
      hour,
      count: 0,
    }));
    let allowedToday = 0;
    let deniedToday = 0;
    let overridesToday = 0;

    for (const row of dayCheckins) {
      if (row.accessDecision === 'ALLOWED') {
        allowedToday += 1;
        hourlyCounts[row.checkinAt.getUTCHours()].count += 1;
      } else if (row.accessDecision === 'OVERRIDE_ALLOWED') {
        overridesToday += 1;
        hourlyCounts[row.checkinAt.getUTCHours()].count += 1;
      } else {
        deniedToday += 1;
      }
    }

    return {
      date: targetIso,
      summary: {
        allowedToday,
        overridesToday,
        deniedToday,
        totalCheckinEventsToday: dayCheckins.length,
        estimatedCurrentOccupancy: branchOccupancy.reduce(
          (a, b) => a + b.estimatedActiveInside,
          0,
        ),
        staleOpenSessions: branchOccupancy.reduce(
          (a, b) => a + b.staleSessionsCount,
          0,
        ),
      },
      branchOccupancy,
      peakHoursUtc: hourlyCounts,
      recentCheckins: recentCheckins.map((c) => ({
        id: c.id,
        branch: c.branch,
        customer: c.customer,
        contractId: c.contractId,
        checkinMethod: c.checkinMethod,
        accessDecision: c.accessDecision,
        denialReason: c.denialReason,
        overrideReason: c.overrideReason,
        status: c.status,
        checkinAt: c.checkinAt.toISOString(),
        checkoutAt: c.checkoutAt?.toISOString() ?? null,
        correctionCount: c.corrections.length,
      })),
    };
  }
}
