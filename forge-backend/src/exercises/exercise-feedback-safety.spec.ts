import { ExercisesController } from './exercises.controller';
import { PrismaService } from '../prisma/prisma.service';
import { AuthenticatedUser } from '../auth/decorators';

describe('Exercise feedback safety', () => {
  const user: AuthenticatedUser = {
    userId: 'member-a', role: 'CLIENT', email: null, name: 'Test member',
  };
  const create = jest.fn(async ({ data }: { data: Record<string, unknown> }) => data);
  const prisma = {
    exercise: { findUnique: jest.fn(async () => ({ id: 'exercise-a' })) },
    exerciseFeedback: { create },
  } as unknown as PrismaService;
  const controller = new ExercisesController(prisma, {} as never);

  beforeEach(() => jest.clearAllMocks());

  it('records pain without recommending continued exercise or fixed load reductions', async () => {
    const result = await controller.submitFeedback(user, 'exercise-a', {
      feltZone: 'Knee', isWarningZone: true,
    });
    expect(result.cueReturned).toContain('Stop this exercise');
    expect(result.cueReturned).not.toMatch(/20%|increase weight|switch to/i);
    expect(create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: user.userId, exerciseId: 'exercise-a',
        feltZone: 'Knee', isWarningZone: true,
      }),
    });
  });

  it('does not treat reported muscle effort as proof of correct technique', async () => {
    const result = await controller.submitFeedback(user, 'exercise-a', {
      feltZone: 'Quadriceps', isWarningZone: false,
    });
    expect(result.cueReturned).toContain('does not confirm correct technique');
    expect(result.cueReturned).not.toContain('activated cleanly');
  });
});

describe('Exercise favorites', () => {
  const user: AuthenticatedUser = {
    userId: 'member-a', role: 'CLIENT', email: null, name: 'Test member',
  };
  const upsert = jest.fn(async ({ create }: { create: Record<string, unknown> }) => create);
  const deleteMany = jest.fn(async () => ({ count: 1 }));
  const findUnique = jest.fn(async () => ({ id: 'exercise-a' }) as { id: string } | null);
  const prisma = {
    exercise: { findUnique },
    exerciseFavorite: { upsert, deleteMany },
  } as unknown as PrismaService;
  const controller = new ExercisesController(prisma, {} as never);

  beforeEach(() => {
    jest.clearAllMocks();
    findUnique.mockResolvedValue({ id: 'exercise-a' });
  });

  it('saves a favorite scoped to the signed-in member', async () => {
    await controller.addFavorite(user, 'exercise-a');
    expect(upsert).toHaveBeenCalledWith({
      where: {
        userId_exerciseId: { userId: 'member-a', exerciseId: 'exercise-a' },
      },
      update: {},
      create: { userId: 'member-a', exerciseId: 'exercise-a' },
    });
  });

  it('removes only the signed-in member favorite', async () => {
    await controller.removeFavorite(user, 'exercise-a');
    expect(deleteMany).toHaveBeenCalledWith({
      where: { userId: 'member-a', exerciseId: 'exercise-a' },
    });
  });

  it('refuses to favorite an unknown exercise', async () => {
    findUnique.mockResolvedValueOnce(null);
    await expect(controller.addFavorite(user, 'missing')).rejects.toThrow(
      'Exercise not found.',
    );
    expect(upsert).not.toHaveBeenCalled();
  });
});
