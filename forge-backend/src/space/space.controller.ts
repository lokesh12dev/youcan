import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Post,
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
import { SpaceGateway } from './space.gateway';

export class CreateSpaceMessageDto {
  @IsOptional()
  @IsString()
  gymId?: string;

  @IsString()
  receiverId: string;

  @IsOptional()
  @IsIn([
    'TEXT',
    'WORKOUT_CARD',
    'DIET_CARD',
    'VIDEO_CARD',
    'ARTICLE_CARD',
    'MEAL_PHOTO',
    'CHECKIN',
    'FORM_CLIP',
  ])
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

@Phase2Only()
@Controller('space')
export class SpaceController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: SpaceGateway,
  ) {}

  @Get('messages')
  async listMessages(
    @CurrentUser() user: AuthenticatedUser,
    @Query('peerId') peerId: string,
    @Query('since') since?: string,
  ) {
    if (!peerId) {
      throw new NotFoundException('peerId is required.');
    }
    return this.prisma.spaceMessage.findMany({
      where: {
        OR: [
          { senderId: user.userId, receiverId: peerId },
          { senderId: peerId, receiverId: user.userId },
        ],
        ...(since ? { createdAt: { gt: new Date(since) } } : {}),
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
    const saved = await this.prisma.spaceMessage.create({
      data: {
        gymId: dto.gymId ?? null,
        senderId: user.userId,
        receiverId: dto.receiverId,
        type: dto.type || 'TEXT',
        body: dto.body,
        metadataJson: dto.metadataJson ?? null,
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
    if (!existing) {
      throw new NotFoundException('Message not found.');
    }
    if (existing.receiverId !== user.userId) {
      throw new ForbiddenException('Only recipient can mark message read.');
    }
    const updated = await this.prisma.spaceMessage.update({
      where: { id },
      data: { readAt: new Date() },
    });
    this.gateway.emitReadReceipt(updated);
    return updated;
  }

  @Roles('TRAINER', 'OWNER')
  @Get('trainer/roster')
  async trainerRoster(@CurrentUser() user: AuthenticatedUser) {
    const memberships = await this.prisma.gymMembership.findMany({
      where: { trainerId: user.userId },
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

  @Roles('TRAINER')
  @Post('trainer/allocate')
  async allocatePlan(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: AllocatePlanDto,
  ) {
    const assignment = await this.prisma.gymMembership.findFirst({
      where: { userId: dto.clientId, trainerId: user.userId },
    });
    if (!assignment) {
      throw new ForbiddenException('Client is not assigned to this trainer.');
    }
    const saved = await this.prisma.spaceMessage.create({
      data: {
        gymId: dto.gymId ?? assignment.gymId,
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
}
