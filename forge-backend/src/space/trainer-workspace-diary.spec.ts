import { ForbiddenException } from '@nestjs/common';
import { TrainerWorkspaceService } from './trainer-workspace.service';

const trainer = { userId: 'trainer-1', name: 'Coach Vikram', role: 'TRAINER' } as never;

function makeService(assigned: boolean) {
  const foodLogFindMany = jest.fn(
    async (_args: { where: Record<string, unknown> }) => [
    {
      id: 'log-1',
      loggedDate: '2026-12-09',
      mealType: 'BREAKFAST',
      itemName: 'Oats',
      calories: 450,
      proteinGrams: 30,
      carbsGrams: 40,
      fatsGrams: 10,
      quantity: 1,
      servingLabel: '1 bowl',
    },
    ],
  );
  const emptyList = async () => [];
  const prisma = {
    gymMembership: {
      findFirst: async () =>
        assigned
          ? {
              userId: 'client-1',
              trainerId: 'trainer-1',
              gymId: 'gym-1',
              user: { id: 'client-1', name: 'Aarav', email: 'a@example.com' },
              gym: { id: 'gym-1', name: 'Downtown' },
            }
          : null,
    },
    workoutSession: { findMany: emptyList },
    workoutPlan: { findMany: emptyList },
    nutritionTarget: { findUnique: async () => null },
    spaceMessage: { findMany: emptyList },
    user: { findUnique: async () => ({}) },
    dietPlanAssignment: { findFirst: async () => null },
    clientCheckIn: { findMany: emptyList },
    customer: { findFirst: async () => null },
    bodyMeasurement: { findMany: emptyList },
    foodLog: { findMany: foodLogFindMany },
  };
  const service = new TrainerWorkspaceService(prisma as never, {} as never);
  return { service, foodLogFindMany };
}

describe('TrainerWorkspaceService.getClientOverview diary review', () => {
  it('returns the last-7-days food logs to the assigned coach', async () => {
    const { service, foodLogFindMany } = makeService(true);
    const overview = await service.getClientOverview(trainer, 'client-1');

    expect(overview.recentFoodLogs).toHaveLength(1);
    expect(overview.recentFoodLogs[0].itemName).toBe('Oats');

    const args = foodLogFindMany.mock.calls[0]![0] as {
      where: { userId: string; loggedDate: { gte: string } };
    };
    expect(args.where.userId).toBe('client-1');
    const expectedGte = new Date(Date.now() - 6 * 24 * 3600 * 1000)
      .toISOString()
      .slice(0, 10);
    expect(args.where.loggedDate.gte).toBe(expectedGte);
  });

  it('rejects an unassigned trainer before any food-log query', async () => {
    const { service, foodLogFindMany } = makeService(false);
    await expect(
      service.getClientOverview(trainer, 'client-1'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(foodLogFindMany).not.toHaveBeenCalled();
  });
});
