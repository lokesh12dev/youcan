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
  Put,
  Query,
} from '@nestjs/common';
import { IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import {
  AuthenticatedUser,
  CurrentUser,
  Phase2Only,
  Roles,
} from '../auth/decorators';
import { PrismaService } from '../prisma/prisma.service';
import {
  activeCoachingMembership,
  findCoachingMembership,
  SPACE_MESSAGE_TYPES,
} from './coaching-access';
import { SpaceGateway } from './space.gateway';
import {
  AssignNutritionTargetsDto,
  CreateTrainerAppointmentDto,
  CreateTrainerProgramDto,
  TrainerProfileUpdateDto,
  TrainerWorkspaceService,
  UpdateAppointmentStatusDto,
} from './trainer-workspace.service';

export class CreateSpaceMessageDto {
  @IsOptional()
  @IsString()
  gymId?: string;

  @IsString()
  receiverId: string;

  @IsOptional()
  @IsIn(SPACE_MESSAGE_TYPES)
  type?: string;

  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  body: string;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  metadataJson?: string;
}

export class AllocatePlanDto {
  @IsString()
  clientId: string;

  @IsOptional()
  @IsString()
  gymId?: string;

  @IsIn(['WORKOUT_CARD', 'DIET_CARD', 'VIDEO_CARD', 'ARTICLE_CARD'])
  cardType: 'WORKOUT_CARD' | 'DIET_CARD' | 'VIDEO_CARD' | 'ARTICLE_CARD';

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title: string;

  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  summary: string;
}

export class ShareFoodSummaryDto {
  @IsString()
  receiverId: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  gymId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(10)
  loggedDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string;
}

@Phase2Only()
@Controller('space')
export class SpaceController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: SpaceGateway,
    private readonly trainerWorkspace: TrainerWorkspaceService,
  ) {}

  @Get('unread-count')
  async unreadCount(@CurrentUser() user: AuthenticatedUser) {
    const unreadMessages = await this.prisma.spaceMessage.findMany({
      where: {
        receiverId: user.userId,
        readAt: null,
      },
      select: { senderId: true },
      take: 200,
    });
    const bySender: Record<string, number> = {};
    for (const msg of unreadMessages) {
      bySender[msg.senderId] = (bySender[msg.senderId] ?? 0) + 1;
    }
    return {
      unreadCount: unreadMessages.length,
      bySender,
    };
  }

  @Get('messages')
  async listMessages(
    @CurrentUser() user: AuthenticatedUser,
    @Query('peerId') peerId: string,
    @Query('since') since?: string,
    @Query('gymId') gymId?: string,
  ) {
    if (!peerId) {
      throw new BadRequestException('peerId is required.');
    }
    const after = since ? new Date(since) : undefined;
    if (after && Number.isNaN(after.getTime())) {
      throw new BadRequestException('since must be a valid date.');
    }
    const membership = await findCoachingMembership(
      this.prisma,
      user.userId,
      peerId,
      gymId,
    );
    if (!membership) {
      throw new ForbiddenException('No matching active coaching assignment.');
    }
    return this.prisma.spaceMessage.findMany({
      where: {
        gymId: membership.gymId,
        OR: [
          { senderId: user.userId, receiverId: peerId },
          { senderId: peerId, receiverId: user.userId },
        ],
        ...(after ? { createdAt: { gt: after } } : {}),
      },
      orderBy: { createdAt: 'asc' },
      take: 100,
    });
  }

  @Post('messages')
  async sendMessage(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateSpaceMessageDto,
  ) {
    const membership = await findCoachingMembership(
      this.prisma,
      user.userId,
      dto.receiverId,
      dto.gymId,
    );
    if (!membership) {
      throw new ForbiddenException('No matching active coaching assignment.');
    }
    const body = dto.body.trim();
    if (!body) throw new BadRequestException('Message must not be empty.');
    const saved = await this.prisma.spaceMessage.create({
      data: {
        gymId: membership.gymId,
        senderId: user.userId,
        receiverId: dto.receiverId,
        type: dto.type || 'TEXT',
        body,
        metadataJson: dto.metadataJson ?? null,
      },
    });
    this.gateway.emitNewMessage(saved);
    return saved;
  }

  @Post('share-food-summary')
  async shareFoodDiarySummary(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ShareFoodSummaryDto,
  ) {
    const membership = await findCoachingMembership(
      this.prisma,
      user.userId,
      dto.receiverId,
      dto.gymId,
    );
    if (!membership) {
      throw new ForbiddenException('No matching active coaching assignment.');
    }
    const targetDate =
      dto.loggedDate && /^\d{4}-\d{2}-\d{2}$/.test(dto.loggedDate)
        ? dto.loggedDate
        : new Date().toISOString().slice(0, 10);

    const logs = await this.prisma.foodLog.findMany({
      where: { userId: user.userId, loggedDate: targetDate },
      select: {
        itemName: true,
        mealType: true,
        calories: true,
        proteinGrams: true,
        carbsGrams: true,
        fatsGrams: true,
      },
    });

    const totalCalories = logs.reduce((acc, item) => acc + item.calories, 0);
    const totalProtein = logs.reduce((acc, item) => acc + item.proteinGrams, 0);
    const totalCarbs = logs.reduce((acc, item) => acc + item.carbsGrams, 0);
    const totalFats = logs.reduce((acc, item) => acc + item.fatsGrams, 0);

    const summaryBody = [
      `Authorized Food Diary Summary (${targetDate})`,
      `${totalCalories} kcal · P ${totalProtein}g · C ${totalCarbs}g · F ${totalFats}g (${logs.length} logged items)`,
      dto.note?.trim() ? `Note: ${dto.note.trim()}` : null,
    ]
      .filter(Boolean)
      .join('\n');

    const saved = await this.prisma.spaceMessage.create({
      data: {
        gymId: membership.gymId,
        senderId: user.userId,
        receiverId: dto.receiverId,
        type: 'DIET_CARD',
        body: summaryBody,
        metadataJson: JSON.stringify({
          authorizedByClient: true,
          loggedDate: targetDate,
          itemCount: logs.length,
          totalCalories,
          totalProtein,
          totalCarbs,
          totalFats,
        }),
      },
    });
    this.gateway.emitNewMessage(saved);
    return saved;
  }

  @Post('messages/:id/read')
  async markRead(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    const existing = await this.prisma.spaceMessage.findUnique({ where: { id } });
    if (!existing || existing.receiverId !== user.userId) {
      throw new NotFoundException('Message not found.');
    }
    if (
      !existing.gymId ||
      !(await findCoachingMembership(
        this.prisma,
        user.userId,
        existing.senderId,
        existing.gymId,
      ))
    ) {
      throw new ForbiddenException('No matching active coaching assignment.');
    }
    const marked = await this.prisma.spaceMessage.updateMany({
      where: { id, receiverId: user.userId, readAt: null },
      data: { readAt: new Date() },
    });
    const updated = await this.prisma.spaceMessage.findUnique({ where: { id } });
    if (!updated) throw new NotFoundException('Message not found.');
    if (marked.count) this.gateway.emitReadReceipt(updated);
    return updated;
  }

  @Roles('TRAINER')
  @Get('trainer/roster')
  async trainerRoster(@CurrentUser() user: AuthenticatedUser) {
    const memberships = await this.prisma.gymMembership.findMany({
      where: { ...activeCoachingMembership(), trainerId: user.userId },
      include: {
        user: { select: { id: true, name: true, role: true } },
        gym: { select: { id: true, name: true } },
      },
      take: 50,
    });

    return memberships.map((m) => ({
      membershipId: m.id,
      clientId: m.user.id,
      clientName: m.user.name,
      gymId: m.gym.id,
      gymName: m.gym.name,
      isAssignedToMe: true,
      status: m.status,
      planName: m.planName,
    }));
  }

  @Roles('CLIENT')
  @Get('member/coaches')
  async memberCoaches(@CurrentUser() user: AuthenticatedUser) {
    const memberships = await this.prisma.gymMembership.findMany({
      where: { ...activeCoachingMembership(), userId: user.userId },
      select: {
        id: true,
        gym: { select: { id: true, name: true } },
        trainer: { select: { id: true, name: true } },
      },
      orderBy: { id: 'asc' },
      take: 50,
    });
    return memberships.map((membership) => ({
      membershipId: membership.id,
      gymId: membership.gym.id,
      gymName: membership.gym.name,
      trainerId: membership.trainer?.id,
      trainerName: membership.trainer?.name,
    }));
  }

  @Roles('TRAINER')
  @Post('trainer/allocate')
  async allocatePlan(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: AllocatePlanDto,
  ) {
    const assignment = await findCoachingMembership(
      this.prisma,
      user.userId,
      dto.clientId,
      dto.gymId,
    );
    if (!assignment || assignment.trainerId !== user.userId) {
      throw new ForbiddenException('Client is not assigned to this trainer.');
    }
    const saved = await this.prisma.spaceMessage.create({
      data: {
        gymId: assignment.gymId,
        senderId: user.userId,
        receiverId: dto.clientId,
        type: dto.cardType,
        body: dto.summary,
        metadataJson: JSON.stringify({ title: dto.title }),
      },
    });
    this.gateway.emitNewMessage(saved);
    return saved;
  }

  @Get('trainer/profile')
  getTrainerProfile(@CurrentUser() user: AuthenticatedUser) {
    return this.trainerWorkspace.getTrainerProfile(user.userId);
  }

  @Put('trainer/profile')
  upsertTrainerProfile(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: TrainerProfileUpdateDto,
  ) {
    return this.trainerWorkspace.upsertTrainerProfile(user.userId, dto);
  }

  @Roles('TRAINER', 'OWNER')
  @Get('trainer/dashboard')
  trainerDashboard(@CurrentUser() user: AuthenticatedUser) {
    return this.trainerWorkspace.getTrainerDashboard(user);
  }

  @Roles('TRAINER', 'OWNER')
  @Get('trainer/clients/:clientId/overview')
  trainerClientOverview(
    @CurrentUser() user: AuthenticatedUser,
    @Param('clientId') clientId: string,
  ) {
    return this.trainerWorkspace.getClientOverview(user, clientId);
  }

  @Roles('TRAINER', 'OWNER')
  @Post('trainer/programs')
  createTrainerProgram(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateTrainerProgramDto,
  ) {
    return this.trainerWorkspace.createAndAssignProgram(user, dto);
  }

  @Roles('TRAINER', 'OWNER')
  @Post('trainer/nutrition-targets')
  assignTrainerNutritionTargets(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: AssignNutritionTargetsDto,
  ) {
    return this.trainerWorkspace.assignNutritionTargets(user, dto);
  }

  @Roles('TRAINER', 'OWNER')
  @Get('trainer/appointments')
  listTrainerAppointments(@CurrentUser() user: AuthenticatedUser) {
    return this.trainerWorkspace.listTrainerAppointments(user);
  }

  @Roles('TRAINER', 'OWNER')
  @Post('trainer/appointments')
  bookTrainerAppointment(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateTrainerAppointmentDto,
  ) {
    return this.trainerWorkspace.bookAppointment(user, dto);
  }

  @Roles('TRAINER', 'OWNER')
  @Patch('trainer/appointments/:id/status')
  updateTrainerAppointmentStatus(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateAppointmentStatusDto,
  ) {
    return this.trainerWorkspace.updateAppointmentStatus(user, id, dto);
  }
}
