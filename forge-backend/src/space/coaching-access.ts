import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export const SPACE_MESSAGE_TYPES = [
  'TEXT', 'WORKOUT_CARD', 'DIET_CARD', 'VIDEO_CARD', 'ARTICLE_CARD',
  'MEAL_CARD', 'RECIPE_CARD',
  'MEAL_PHOTO', 'CHECKIN', 'FORM_CLIP', 'VOICE_NOTE', 'DOCUMENT', 'VIDEO',
];

export const FOOD_SUMMARY_MESSAGE_TYPE = 'FOOD_SUMMARY';

export function activeCoachingMembership(): Prisma.GymMembershipWhereInput {
  return {
    status: { in: ['TRIAL', 'ACTIVE'] },
    OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
    user: { role: 'CLIENT' },
    trainer: { role: 'TRAINER' },
  };
}

export async function findCoachingMembership(
  prisma: PrismaService,
  actorId: string,
  peerId: string,
  gymId?: string,
) {
  if (!actorId || !peerId || actorId === peerId) return null;
  const memberships = await prisma.gymMembership.findMany({
    where: {
      gymId,
      AND: [
        activeCoachingMembership(),
        {
          OR: [
            { userId: actorId, trainerId: peerId },
            { userId: peerId, trainerId: actorId },
          ],
        },
      ],
    },
    select: { gymId: true, trainerId: true },
    take: 2,
  });
  return memberships.length === 1 ? memberships[0] : null;
}
