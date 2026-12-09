import { NotFoundException } from '@nestjs/common';
import { FormController } from './form.controller';
import { PrismaService } from '../prisma/prisma.service';
import { AuthenticatedUser } from '../auth/decorators';

describe('Form session access (owner + assigned coach)', () => {
  const owner: AuthenticatedUser = {
    userId: 'client-a', role: 'CLIENT', email: null, name: 'Client A',
  };
  const coach: AuthenticatedUser = {
    userId: 'trainer-a', role: 'TRAINER', email: null, name: 'Trainer A',
  };
  const stranger: AuthenticatedUser = {
    userId: 'user-x', role: 'CLIENT', email: null, name: 'Stranger',
  };

  const session: Record<string, unknown> = {
    id: 'fs-1',
    userId: 'client-a',
    exerciseName: 'Squat',
    totalReps: 10,
    avgFormScore: 82,
    faultsJson: null,
    videoKey: null,
    videoUrl: null,
  };

  const findUnique = jest.fn(async (): Promise<Record<string, unknown> | null> => session);
  const findMany = jest.fn(async () => [{ gymId: 'gym-1', trainerId: 'trainer-a' }]);
  const prisma = {
    formSession: { findUnique },
    gymMembership: { findMany },
  } as unknown as PrismaService;
  const controller = new FormController(prisma);

  beforeEach(() => {
    jest.clearAllMocks();
    findUnique.mockResolvedValue(session);
    findMany.mockResolvedValue([{ gymId: 'gym-1', trainerId: 'trainer-a' }]);
  });

  it('owner reads their own session without a membership lookup', async () => {
    await expect(controller.getSession(owner, 'fs-1')).resolves.toMatchObject({ id: 'fs-1' });
    expect(findMany).not.toHaveBeenCalled();
  });

  it('actively assigned coach reads the client session', async () => {
    await expect(controller.getSession(coach, 'fs-1')).resolves.toMatchObject({ id: 'fs-1' });
    expect(findMany).toHaveBeenCalledTimes(1);
  });

  it('unrelated user gets a 404 when no coaching relation exists', async () => {
    findMany.mockResolvedValue([]);
    await expect(controller.getSession(stranger, 'fs-1')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('missing session is a 404 for everyone', async () => {
    findUnique.mockResolvedValue(null);
    await expect(controller.getSession(coach, 'missing')).rejects.toBeInstanceOf(NotFoundException);
    await expect(controller.getSession(owner, 'missing')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('coach without a video still passes access but hits the storage boundary', async () => {
    await expect(controller.getVideo(coach, 'fs-1', {} as never)).rejects.toThrow(
      'No video associated with this session',
    );
  });
});
