import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';
import {
  AuthenticatedUser,
  CurrentUser,
  OwnerConsoleOnly,
  Phase2Only,
  Roles,
} from '../auth/decorators';
import { PrismaService } from '../prisma/prisma.service';

export class UpdatePricingDto {
  @IsInt()
  @Min(1)
  @Max(1000000)
  monthlyFeeInr: number;
}

export class AdjustOccupancyDto {
  @IsInt()
  @Min(-50)
  @Max(50)
  delta: number;
}

export class CreateLeadDto {
  @IsString()
  gymId: string;

  @IsString()
  @MinLength(1)
  @MaxLength(80)
  name: string;

  @IsString()
  @MinLength(5)
  @MaxLength(24)
  phone: string;

  @IsOptional()
  @IsIn(['INQUIRY', 'TRIAL', 'CONVERTED', 'RENEWAL_DUE'])
  stage?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class UpdateLeadStageDto {
  @IsIn(['INQUIRY', 'TRIAL', 'CONVERTED', 'RENEWAL_DUE'])
  stage: string;
}

export class ToggleEquipmentDto {
  @IsIn(['OPERATIONAL', 'MAINTENANCE_DUE'])
  status: string;
}

/**
 * Legacy prototype OwnerController preserved under /owner/legacy during Phase 1
 * migration until Phase 2-5 accounting/CRM/inventory controllers supersede it.
 */
@Phase2Only()
@OwnerConsoleOnly()
@Roles('OWNER')
@Controller('owner/legacy')
export class OwnerController {
  constructor(private readonly prisma: PrismaService) {}

  private async verifyOwnedGym(userId: string, gymId?: string) {
    const gym = gymId
      ? await this.prisma.gym.findUnique({ where: { id: gymId } })
      : await this.prisma.gym.findFirst({ where: { ownerId: userId } });

    if (!gym) {
      throw new NotFoundException('Owned gym not found.');
    }
    if (gym.ownerId !== userId) {
      throw new ForbiddenException('You do not own this gym.');
    }
    return gym;
  }

  @Get('overview')
  async overview(
    @CurrentUser() user: AuthenticatedUser,
    @Query('gymId') gymId?: string,
  ) {
    const gym = await this.verifyOwnedGym(user.userId, gymId);

    const nearby = await this.prisma.gym.findMany({
      where: {
        id: { not: gym.id },
        ...(gym.zone ? { zone: gym.zone } : {}),
      },
      take: 10,
      orderBy: { name: 'asc' },
    });

    const fees = nearby
      .map((g) => g.monthlyFeeInr)
      .filter((f): f is number => typeof f === 'number');
    const areaAvgFeeInr =
      fees.length > 0
        ? Math.round(fees.reduce((a, b) => a + b, 0) / fees.length)
        : null;

    return { gym, areaAvgFeeInr, nearby };
  }

  @Post('gyms/:id/occupancy')
  async adjustOccupancy(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: AdjustOccupancyDto,
  ) {
    const gym = await this.verifyOwnedGym(user.userId, id);
    const next = Math.max(0, gym.activeOccupancy + dto.delta);
    return this.prisma.gym.update({
      where: { id },
      data: { activeOccupancy: next },
    });
  }

  @Patch('gyms/:id/pricing')
  async updatePricing(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdatePricingDto,
  ) {
    await this.verifyOwnedGym(user.userId, id);
    return this.prisma.gym.update({
      where: { id },
      data: { monthlyFeeInr: dto.monthlyFeeInr },
    });
  }

  @Get('crm/leads')
  async listLeads(
    @CurrentUser() user: AuthenticatedUser,
    @Query('gymId') gymId?: string,
  ) {
    const gym = await this.verifyOwnedGym(user.userId, gymId);
    return this.prisma.crmLead.findMany({
      where: { gymId: gym.id },
      orderBy: { createdAt: 'desc' },
    });
  }

  @Post('crm/leads')
  async createLead(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateLeadDto,
  ) {
    await this.verifyOwnedGym(user.userId, dto.gymId);
    return this.prisma.crmLead.create({
      data: {
        gymId: dto.gymId,
        name: dto.name.trim(),
        phone: dto.phone.trim(),
        stage: dto.stage || 'INQUIRY',
        notes: dto.notes?.trim() ?? null,
      },
    });
  }

  @Patch('crm/leads/:id/stage')
  async updateLeadStage(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateLeadStageDto,
  ) {
    const lead = await this.prisma.crmLead.findUnique({ where: { id } });
    if (!lead) throw new NotFoundException('Lead not found.');
    await this.verifyOwnedGym(user.userId, lead.gymId);
    return this.prisma.crmLead.update({
      where: { id },
      data: { stage: dto.stage },
    });
  }

  @Post('crm/remind')
  async sendReminder() {
    throw new BadRequestException(
      'External WhatsApp reminders are disabled until Phase 2 official messaging.',
    );
  }

  @Get('erp/summary')
  async erpSummary(
    @CurrentUser() user: AuthenticatedUser,
    @Query('gymId') gymId?: string,
  ) {
    const targetGym = await this.verifyOwnedGym(user.userId, gymId);

    const [transactions, equipment] = await Promise.all([
      this.prisma.erpTransaction.findMany({
        where: { gymId: targetGym.id },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.equipmentItem.findMany({
        where: { gymId: targetGym.id },
        orderBy: { name: 'asc' },
      }),
    ]);

    const revenueInr = transactions
      .filter((t) => t.type.endsWith('REVENUE'))
      .reduce((s, t) => s + t.amountInr, 0);
    const payoutInr = transactions
      .filter((t) => !t.type.endsWith('REVENUE'))
      .reduce((s, t) => s + t.amountInr, 0);

    return {
      revenueInr,
      payoutInr,
      netInr: revenueInr - payoutInr,
      transactions,
      equipment,
    };
  }

  @Patch('erp/equipment/:id')
  async toggleEquipment(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: ToggleEquipmentDto,
  ) {
    const item = await this.prisma.equipmentItem.findUnique({ where: { id } });
    if (!item) throw new NotFoundException('Equipment item not found.');
    await this.verifyOwnedGym(user.userId, item.gymId);
    return this.prisma.equipmentItem.update({
      where: { id },
      data: {
        status: dto.status,
        lastServicedAt:
          dto.status === 'OPERATIONAL'
            ? new Date().toISOString().slice(0, 10)
            : undefined,
      },
    });
  }
}
