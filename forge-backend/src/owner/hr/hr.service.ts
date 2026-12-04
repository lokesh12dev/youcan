import { BadRequestException, ConflictException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { parseIsoDateStrict } from '../accounting/accounting.types';
import { OwnerAuditService } from '../audit/owner-audit.service';
import { CreateEmployeeDto, EmployeeShiftDto, StaffAttendanceDto } from './hr.dto';

type StaffScope = { organizationId: string; branchId: string };
const shiftDetails = { attendance: true } satisfies Prisma.EmployeeShiftInclude;

@Injectable()
export class HrService {
  constructor(private readonly prisma: PrismaService, private readonly audit: OwnerAuditService) {}

  async create(scope: StaffScope, actorUserId: string, dto: CreateEmployeeDto) {
    const fullName = dto.fullName.trim();
    const jobTitle = dto.jobTitle.trim();
    if (!fullName || !jobTitle) throw new BadRequestException('Staff name and job title are required.');
    const hiredOn = parseIsoDateStrict(dto.hiredOn);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const employee = await tx.employee.create({
          data: { ...scope, createdById: actorUserId, code: dto.code, fullName, jobTitle, hiredOn },
        });
        await this.audit.record({
          ...scope, actorUserId, action: 'EMPLOYEE_CREATED', resourceType: 'EMPLOYEE', resourceId: employee.id,
        }, tx);
        return employee;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('An employee with this code already exists.');
      }
      throw error;
    }
  }

  async employees(scope: StaffScope, after?: string) {
    const rows = await this.prisma.employee.findMany({
      where: { ...scope, id: after ? { gt: after } : undefined },
      orderBy: { id: 'asc' }, take: 101,
    });
    return { items: rows.slice(0, 100), nextCursor: rows[100] ? rows[99].id : null };
  }

  async shifts(scope: StaffScope, employeeId: string, after?: string) {
    await this.employee(this.prisma, scope, employeeId);
    const rows = await this.prisma.employeeShift.findMany({
      where: { employeeId, id: after ? { gt: after } : undefined },
      orderBy: { id: 'asc' }, take: 101, include: shiftDetails,
    });
    return {
      items: rows.slice(0, 100).map(({ idempotencyKey: _key, ...row }) => row),
      nextCursor: rows[100] ? rows[99].id : null,
    };
  }

  async schedule(scope: StaffScope, employeeId: string, actorUserId: string, dto: EmployeeShiftDto) {
    const startsAt = new Date(dto.startsAt);
    const endsAt = new Date(dto.endsAt);
    if (!Number.isFinite(startsAt.getTime()) || !Number.isFinite(endsAt.getTime()) || endsAt <= startsAt) {
      throw new BadRequestException('A shift must have a valid start and a later end.');
    }
    return this.prisma.$transaction(async (tx) => {
      const employee = await this.employee(tx, scope, employeeId);
      const localStart = this.branchDate(startsAt, employee.branch.timezone);
      if (localStart < employee.hiredOn.toISOString().slice(0, 10)) {
        throw new BadRequestException('The shift precedes the hire date.');
      }
      await this.lock(tx, `employee:${employeeId}`);
      const existing = await tx.employeeShift.findUnique({
        where: { employeeId_idempotencyKey: { employeeId, idempotencyKey: dto.idempotencyKey } },
      });
      if (existing) {
        if (existing.startsAt.getTime() !== startsAt.getTime() || existing.endsAt.getTime() !== endsAt.getTime()) {
          throw new ConflictException('The shift key has already been used for a different schedule.');
        }
        const { idempotencyKey: _key, ...record } = existing;
        return record;
      }
      const overlap = await tx.employeeShift.findFirst({
        where: { employeeId, startsAt: { lt: endsAt }, endsAt: { gt: startsAt } }, select: { id: true },
      });
      if (overlap) throw new ConflictException('This employee already has an overlapping shift.');
      const shift = await tx.employeeShift.create({
        data: { employeeId, scheduledById: actorUserId, idempotencyKey: dto.idempotencyKey, startsAt, endsAt },
      });
      await this.audit.record({
        ...scope, actorUserId, action: 'STAFF_SHIFT_SCHEDULED', resourceType: 'EMPLOYEE_SHIFT', resourceId: shift.id,
      }, tx);
      const { idempotencyKey: _key, ...record } = shift;
      return record;
    });
  }

  async attendance(scope: StaffScope, employeeId: string, shiftId: string, actorUserId: string, dto: StaffAttendanceDto) {
    const checkedInAt = dto.checkedInAt ? new Date(dto.checkedInAt) : null;
    const checkedOutAt = dto.checkedOutAt ? new Date(dto.checkedOutAt) : null;
    const note = dto.note?.trim() || null;
    if (dto.absent ? checkedInAt || checkedOutAt
      : !checkedInAt || !checkedOutAt || !Number.isFinite(checkedInAt.getTime()) ||
        !Number.isFinite(checkedOutAt.getTime()) || checkedOutAt <= checkedInAt || checkedOutAt > new Date()) {
      throw new BadRequestException('Use a completed check-in and check-out interval or record absence.');
    }
    return this.prisma.$transaction(async (tx) => {
      await this.employee(tx, scope, employeeId);
      const shift = await tx.employeeShift.findFirst({
        where: { id: shiftId, employeeId },
      });
      if (!shift) throw new NotFoundException('Scheduled shift was not found for this employee.');
      if (shift.startsAt > new Date() || (dto.absent && shift.endsAt > new Date())) {
        throw new BadRequestException('Attendance requires a started shift or a completed shift for absence.');
      }
      if (checkedInAt && checkedOutAt && (checkedInAt >= shift.endsAt || checkedOutAt <= shift.startsAt)) {
        throw new BadRequestException('The attendance interval must overlap the scheduled shift.');
      }
      await this.lock(tx, `employee:${employeeId}`);
      const previous = await tx.staffAttendance.findUnique({ where: { shiftId } });
      if (previous) {
        if (previous.absent !== dto.absent || previous.note !== note ||
            previous.checkedInAt?.getTime() !== checkedInAt?.getTime() ||
            previous.checkedOutAt?.getTime() !== checkedOutAt?.getTime()) {
          throw new ConflictException('Attendance has already been recorded for this shift.');
        }
        return previous;
      }
      if (checkedInAt && checkedOutAt) {
        const overlap = await tx.staffAttendance.findFirst({
          where: {
            shift: { employeeId }, checkedInAt: { lt: checkedOutAt }, checkedOutAt: { gt: checkedInAt },
          },
          select: { id: true },
        });
        if (overlap) throw new ConflictException('This attendance overlaps another shift for this employee.');
      }
      const attendance = await tx.staffAttendance.create({
        data: { shiftId, recordedById: actorUserId, absent: dto.absent, checkedInAt, checkedOutAt, note },
      });
      await this.audit.record({
        ...scope, actorUserId, action: 'STAFF_ATTENDANCE_RECORDED', resourceType: 'EMPLOYEE_SHIFT', resourceId: shiftId,
      }, tx);
      return attendance;
    });
  }

  private async employee(tx: Prisma.TransactionClient, scope: StaffScope, employeeId: string) {
    const employee = await tx.employee.findFirst({ where: { ...scope, id: employeeId }, select: { hiredOn: true, branch: { select: { timezone: true } } } });
    if (!employee) throw new NotFoundException('Employee was not found in this branch.');
    return employee;
  }

  private branchDate(date: Date, timeZone: string) {
    try {
      const parts = new Intl.DateTimeFormat('en', {
        timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
      }).formatToParts(date);
      return ['year', 'month', 'day'].map((kind) => parts.find((part) => part.type === kind)?.value).join('-');
    } catch {
      throw new ServiceUnavailableException('The branch time zone must be configured before scheduling shifts.');
    }
  }

  private async lock(tx: Prisma.TransactionClient, scope: string) {
    const key = `forge-hr:${scope}`;
    await tx.$queryRaw`SELECT 1 FROM (SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))) AS lock`;
  }
}
