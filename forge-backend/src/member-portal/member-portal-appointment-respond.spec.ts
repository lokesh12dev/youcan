import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { MemberPortalController } from './member-portal.controller';

type AppointmentRow = {
  id: string;
  status: string;
  scheduledStartAt: Date;
  scheduledEndAt: Date;
  trainer: { name: string };
  branch: { name: string };
};

function makeController(appointment: AppointmentRow | null) {
  const update = jest.fn(
    async (args: { data: Record<string, unknown> }): Promise<AppointmentRow> => {
      if (!appointment) throw new Error('update called without appointment');
      return { ...appointment, status: String(args.data.status) };
    },
  );
  const findFirst = jest.fn(
    async (_args: { where: Record<string, unknown> }): Promise<AppointmentRow | null> =>
      appointment,
  );
  const prisma = {
    trainingAppointment: { findFirst, update },
  };
  const controller = new MemberPortalController(
    prisma as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
  );
  return { controller, findFirst, update };
}

const user = { userId: 'member-1', role: 'CLIENT' } as never;

function appointment(status: string, endOffsetMs = 24 * 3600 * 1000): AppointmentRow {
  const end = new Date(Date.now() + endOffsetMs);
  return {
    id: 'appt-1',
    status,
    scheduledStartAt: new Date(end.getTime() - 3600 * 1000),
    scheduledEndAt: end,
    trainer: { name: 'Alex Coach' },
    branch: { name: 'Downtown' },
  };
}

describe('MemberPortalController.respondToAppointment', () => {
  it('confirms a SCHEDULED appointment', async () => {
    const { controller, update } = makeController(appointment('SCHEDULED'));
    const result = await controller.respondToAppointment(user, 'appt-1', {
      action: 'CONFIRM',
    });
    expect(result.status).toBe('CONFIRMED');
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { status: 'CONFIRMED' } }),
    );
  });

  it('confirm is idempotent when already CONFIRMED', async () => {
    const { controller, update } = makeController(appointment('CONFIRMED'));
    const result = await controller.respondToAppointment(user, 'appt-1', {
      action: 'CONFIRM',
    });
    expect(result.status).toBe('CONFIRMED');
    expect(update).not.toHaveBeenCalled();
  });

  it('rejects confirming a COMPLETED appointment', async () => {
    const { controller, update } = makeController(appointment('COMPLETED'));
    await expect(
      controller.respondToAppointment(user, 'appt-1', { action: 'CONFIRM' }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(update).not.toHaveBeenCalled();
  });

  it('cancels a CONFIRMED future appointment with a trimmed reason', async () => {
    const { controller, update } = makeController(appointment('CONFIRMED'));
    const result = await controller.respondToAppointment(user, 'appt-1', {
      action: 'CANCEL',
      reason: '  Sick today  ',
    });
    expect(result.status).toBe('CANCELLED_BY_MEMBER');
    const data = update.mock.calls[0]![0].data;
    expect(data.status).toBe('CANCELLED_BY_MEMBER');
    expect(data.cancellationReason).toBe('Sick today');
    expect(data.cancelledAt).toBeInstanceOf(Date);
  });

  it('rejects cancelling an appointment that already ended', async () => {
    const { controller, update } = makeController(
      appointment('SCHEDULED', -3600 * 1000),
    );
    await expect(
      controller.respondToAppointment(user, 'appt-1', { action: 'CANCEL' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(update).not.toHaveBeenCalled();
  });

  it('rejects cancelling an already-cancelled appointment', async () => {
    const { controller } = makeController(appointment('CANCELLED_BY_TRAINER'));
    await expect(
      controller.respondToAppointment(user, 'appt-1', { action: 'CANCEL' }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('returns 404 for an appointment owned by another member', async () => {
    const { controller, findFirst } = makeController(null);
    await expect(
      controller.respondToAppointment(user, 'other-appt', { action: 'CONFIRM' }),
    ).rejects.toBeInstanceOf(NotFoundException);
    const where = findFirst.mock.calls[0]![0].where;
    expect(where.customer).toEqual({
      linkedUserId: 'member-1',
      status: 'ACTIVE',
    });
  });
});
