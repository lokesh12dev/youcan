import { Controller, Get, NotFoundException, Param, Query } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Controller('gyms')
export class GymsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list(
    @Query('q') q?: string,
    @Query('zone') zone?: string,
    @Query('limit') limit = '50',
  ) {
    const take = Math.min(Math.max(Number(limit) || 50, 1), 200);
    return this.prisma.gym.findMany({
      where: {
        ...(zone ? { zone } : {}),
        ...(q
          ? {
              OR: [
                { name: { contains: q, mode: 'insensitive' } },
                { locality: { contains: q, mode: 'insensitive' } },
                { pinCode: { contains: q, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      take,
      orderBy: { name: 'asc' },
    });
  }

  @Get(':id/competitors')
  async competitors(@Param('id') id: string) {
    const gym = await this.prisma.gym.findUnique({ where: { id } });
    if (!gym) {
      throw new NotFoundException('Gym not found.');
    }

    const nearby = await this.prisma.gym.findMany({
      where: {
        id: { not: id },
        ...(gym.zone ? { zone: gym.zone } : {}),
      },
      take: 15,
    });

    const fees = nearby
      .map((g) => g.monthlyFeeInr)
      .filter((f): f is number => typeof f === 'number');
    const avgAreaFee =
      fees.length > 0
        ? Math.round(fees.reduce((a, b) => a + b, 0) / fees.length)
        : null;

    return { gym, avgAreaFee, nearby };
  }
}
