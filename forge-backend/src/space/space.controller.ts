import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Headers,
  NotFoundException,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';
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
  FOOD_SUMMARY_MESSAGE_TYPE,
} from './coaching-access';
import { SpaceGateway } from './space.gateway';
import {
  AssignClientDietPlanDto,
  AssignNutritionTargetsDto,
  CreateProgramTemplateDto,
  CreateTrainerAppointmentDto,
  CreateTrainerNoteDto,
  CreateTrainerProgramDto,
  ReviewCheckInDto,
  ShareMealWithClientDto,
  ShareRecipeWithClientDto,
  SubmitCheckInDto,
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

  @IsOptional()
  @IsString()
  @MaxLength(64)
  replyToMessageId?: string;
}

export class ReactSpaceMessageDto {
  @IsIn(['👍', '🔥', '💪', '❤️', '👏', '🙏'])
  emoji: string;
}

export class UploadSpaceAttachmentDto {
  @IsString()
  receiverId: string;

  @IsOptional()
  @IsString()
  gymId?: string;

  @IsIn(['PHOTO', 'DOCUMENT', 'VOICE_NOTE', 'VIDEO'])
  kind: 'PHOTO' | 'DOCUMENT' | 'VOICE_NOTE' | 'VIDEO';

  @IsString()
  @MinLength(1)
  @MaxLength(180)
  filename: string;

  @IsString()
  @MinLength(3)
  @MaxLength(120)
  mimeType: string;

  @IsString()
  @MinLength(4)
  contentBase64: string;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  caption?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(600)
  durationSec?: number;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  replyToMessageId?: string;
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
    @Query('before') before?: string,
    @Query('limit') limitRaw?: string,
    @Query('gymId') gymId?: string,
    @Query('search') search?: string,
  ) {
    if (!peerId) {
      throw new BadRequestException('peerId is required.');
    }
    const after = since ? new Date(since) : undefined;
    if (after && Number.isNaN(after.getTime())) {
      throw new BadRequestException('since must be a valid date.');
    }
    const beforeDate = before ? new Date(before) : undefined;
    if (beforeDate && Number.isNaN(beforeDate.getTime())) {
      throw new BadRequestException('before must be a valid date.');
    }
    const parsedLimit = limitRaw ? Number.parseInt(limitRaw, 10) : 150;
    const take = Number.isFinite(parsedLimit)
      ? Math.min(Math.max(parsedLimit, 1), 150)
      : 150;

    const membership = await findCoachingMembership(
      this.prisma,
      user.userId,
      peerId,
      gymId,
    );
    if (!membership) {
      throw new ForbiddenException('No matching active coaching assignment.');
    }
    const q = search?.trim();
    const where = {
      gymId: membership.gymId,
      OR: [
        { senderId: user.userId, receiverId: peerId },
        { senderId: peerId, receiverId: user.userId },
      ],
      ...(after ? { createdAt: { gt: after } } : {}),
      ...(beforeDate ? { createdAt: { lt: beforeDate } } : {}),
      ...(q
        ? {
            AND: [
              {
                OR: [
                  { body: { contains: q, mode: 'insensitive' as const } },
                  { metadataJson: { contains: q, mode: 'insensitive' as const } },
                ],
              },
            ],
          }
        : {}),
    };

    if (beforeDate || limitRaw) {
      const desc = await this.prisma.spaceMessage.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take,
      });
      return desc.reverse();
    }

    return this.prisma.spaceMessage.findMany({
      where,
      orderBy: { createdAt: 'asc' },
      take,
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
        replyToMessageId: dto.replyToMessageId ?? null,
      },
    });
    this.gateway.emitNewMessage(saved);
    return saved;
  }

  @Post('messages/:id/react')
  async reactToMessage(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: ReactSpaceMessageDto,
  ) {
    const existing = await this.prisma.spaceMessage.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Message not found.');
    if (existing.senderId !== user.userId && existing.receiverId !== user.userId) {
      throw new NotFoundException('Message not found.');
    }
    const peerId = existing.senderId === user.userId ? existing.receiverId : existing.senderId;
    const membership = await findCoachingMembership(
      this.prisma,
      user.userId,
      peerId,
      existing.gymId ?? undefined,
    );
    if (!membership) {
      throw new ForbiddenException('No matching active coaching assignment.');
    }
    let list: Array<{ userId: string; emoji: string }> = [];
    try {
      const parsed = existing.reactionsJson ? JSON.parse(existing.reactionsJson) : [];
      if (Array.isArray(parsed)) {
        list = parsed.filter((r) => r && typeof r.userId === 'string' && typeof r.emoji === 'string');
      }
    } catch {
      list = [];
    }
    const existsIdx = list.findIndex((r) => r.userId === user.userId && r.emoji === dto.emoji);
    if (existsIdx >= 0) {
      list.splice(existsIdx, 1);
    } else {
      list.push({ userId: user.userId, emoji: dto.emoji });
    }
    const updated = await this.prisma.spaceMessage.update({
      where: { id },
      data: { reactionsJson: JSON.stringify(list) },
    });
    this.gateway.emitReaction(updated);
    return updated;
  }

  @Post('attachments')
  async uploadAttachment(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UploadSpaceAttachmentDto,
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

    const mime = dto.mimeType.trim().toLowerCase();
    const allowedMimes = new Set([
      'image/jpeg', 'image/png', 'image/webp',
      'application/pdf', 'text/plain',
      'audio/mp4', 'audio/aac', 'audio/mpeg', 'audio/ogg', 'audio/wav', 'audio/m4a', 'audio/x-m4a',
      'video/mp4',
    ]);
    if (!allowedMimes.has(mime)) {
      throw new BadRequestException(`Unsupported coaching attachment MIME type: ${mime}`);
    }

    const cleanB64 = dto.contentBase64.replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
    const buf = Buffer.from(cleanB64, 'base64');
    if (!buf.length || buf.length > 6 * 1024 * 1024) {
      throw new BadRequestException('Attachment must be non-empty and under 6 MB.');
    }
    if (mime === 'application/pdf' && !buf.subarray(0, 4).equals(Buffer.from('%PDF'))) {
      throw new BadRequestException('Invalid PDF file signature.');
    }
    if (mime === 'image/png' && !buf.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) {
      throw new BadRequestException('Invalid PNG file signature.');
    }
    if (mime === 'image/jpeg' && !(buf[0] === 0xff && buf[1] === 0xd8)) {
      throw new BadRequestException('Invalid JPEG file signature.');
    }

    const safeExt = path.extname(dto.filename).replace(/[^a-zA-Z0-9.]/g, '') || '.bin';
    const storageDir = path.resolve(process.cwd(), 'var', 'space_attachments');
    fs.mkdirSync(storageDir, { recursive: true });
    const storageKey = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${safeExt}`;
    fs.writeFileSync(path.join(storageDir, storageKey), buf);

    const msgType =
      dto.kind === 'PHOTO'
        ? 'MEAL_PHOTO'
        : dto.kind === 'VOICE_NOTE'
          ? 'VOICE_NOTE'
          : dto.kind === 'VIDEO'
            ? 'VIDEO'
            : 'DOCUMENT';
    const displayBody =
      dto.caption?.trim() ||
      (dto.kind === 'VOICE_NOTE'
        ? `Voice Note (${dto.durationSec ?? 0}s)`
        : dto.kind === 'DOCUMENT'
          ? `Shared Document: ${dto.filename.trim()}`
          : `Shared Media: ${dto.filename.trim()}`);

    const att = await this.prisma.spaceAttachment.create({
      data: {
        gymId: membership.gymId,
        uploaderId: user.userId,
        receiverId: dto.receiverId,
        kind: dto.kind,
        filename: dto.filename.trim().slice(0, 180),
        mimeType: mime,
        bytes: buf.length,
        storageKey,
      },
    });

    const meta = JSON.stringify({
      attachmentId: att.id,
      filename: att.filename,
      mimeType: att.mimeType,
      bytes: att.bytes,
      durationSec: dto.durationSec ?? null,
      downloadPath: `/api/v1/space/attachments/${att.id}`,
      imageUrl: dto.kind === 'PHOTO' ? `/api/v1/space/attachments/${att.id}` : undefined,
    });

    const msg = await this.prisma.spaceMessage.create({
      data: {
        gymId: membership.gymId,
        senderId: user.userId,
        receiverId: dto.receiverId,
        type: msgType,
        body: displayBody,
        metadataJson: meta,
        replyToMessageId: dto.replyToMessageId ?? null,
      },
    });
    await this.prisma.spaceAttachment.update({
      where: { id: att.id },
      data: { messageId: msg.id },
    });

    this.gateway.emitNewMessage(msg);
    return { attachment: att, message: msg };
  }

  @Get('attachments/:attId')
  async downloadAttachment(
    @CurrentUser() user: AuthenticatedUser,
    @Param('attId') attId: string,
    @Headers('range') rangeHeader: string | undefined,
    @Res() res: Response,
  ) {
    const att = await this.prisma.spaceAttachment.findUnique({ where: { id: attId } });
    if (!att || (att.uploaderId !== user.userId && att.receiverId !== user.userId)) {
      throw new NotFoundException('Attachment not found.');
    }
    const filePath = path.resolve(process.cwd(), 'var', 'space_attachments', path.basename(att.storageKey));
    if (!fs.existsSync(filePath)) {
      throw new NotFoundException('Attachment binary missing on storage.');
    }
    const stat = fs.statSync(filePath);
    res.setHeader('Content-Type', att.mimeType);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `inline; filename="${att.filename.replace(/"/g, '')}"`);

    if (rangeHeader && rangeHeader.startsWith('bytes=')) {
      const [startStr, endStr] = rangeHeader.slice(6).split('-');
      const start = Math.max(0, Number(startStr) || 0);
      const end = endStr ? Math.min(stat.size - 1, Number(endStr)) : stat.size - 1;
      if (start <= end && start < stat.size) {
        res.status(206);
        res.setHeader('Content-Range', `bytes ${start}-${end}/${stat.size}`);
        res.setHeader('Content-Length', String(end - start + 1));
        fs.createReadStream(filePath, { start, end }).pipe(res);
        return;
      }
    }
    res.setHeader('Content-Length', String(stat.size));
    fs.createReadStream(filePath).pipe(res);
  }

  @Roles('CLIENT')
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
    const targetDate = dto.loggedDate ?? new Date().toISOString().slice(0, 10);
    const date = new Date(`${targetDate}T00:00:00Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(targetDate) ||
        !Number.isFinite(date.getTime()) ||
        date.toISOString().slice(0, 10) !== targetDate) {
      throw new BadRequestException('Choose a valid diary date.');
    }

    const logs = await this.prisma.foodLog.findMany({
      where: { userId: user.userId, loggedDate: targetDate },
      select: {
        calories: true,
        proteinGrams: true,
        carbsGrams: true,
        fatsGrams: true,
      },
    });
    if (logs.length === 0) {
      throw new BadRequestException('No synced food entries for this day. Log and sync a meal first.');
    }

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

    const id = `food_${crypto.createHash('sha256').update(JSON.stringify([
      membership.gymId, user.userId, dto.receiverId, summaryBody,
    ])).digest('hex')}`;
    const result = await this.prisma.spaceMessage.createMany({
      skipDuplicates: true,
      data: {
        id,
        gymId: membership.gymId,
        senderId: user.userId,
        receiverId: dto.receiverId,
        type: FOOD_SUMMARY_MESSAGE_TYPE,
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
    const saved = await this.prisma.spaceMessage.findUniqueOrThrow({ where: { id } });
    if (result.count) this.gateway.emitNewMessage(saved);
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
  @Post('trainer/diet-plans')
  assignClientDietPlan(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: AssignClientDietPlanDto,
  ) {
    return this.trainerWorkspace.assignClientDietPlan(user, dto);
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

  @Roles('TRAINER')
  @Get('trainer/clients/:clientId/notes')
  listTrainerClientNotes(
    @CurrentUser() user: AuthenticatedUser,
    @Param('clientId') clientId: string,
  ) {
    return this.trainerWorkspace.listClientNotes(user, clientId);
  }

  @Roles('TRAINER')
  @Post('trainer/clients/:clientId/notes')
  createTrainerClientNote(
    @CurrentUser() user: AuthenticatedUser,
    @Param('clientId') clientId: string,
    @Body() dto: CreateTrainerNoteDto,
  ) {
    return this.trainerWorkspace.createClientNote(user, clientId, dto);
  }

  @Roles('TRAINER')
  @Delete('trainer/clients/:clientId/notes/:noteId')
  deleteTrainerClientNote(
    @CurrentUser() user: AuthenticatedUser,
    @Param('clientId') clientId: string,
    @Param('noteId') noteId: string,
  ) {
    return this.trainerWorkspace.deleteClientNote(user, clientId, noteId);
  }

  @Roles('CLIENT')
  @Post('member/check-ins')
  submitMemberCheckIn(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: SubmitCheckInDto,
  ) {
    return this.trainerWorkspace.submitMemberCheckIn(user, dto);
  }

  @Roles('CLIENT')
  @Get('member/check-ins')
  listMemberCheckIns(@CurrentUser() user: AuthenticatedUser) {
    return this.trainerWorkspace.listMemberCheckIns(user);
  }

  @Roles('TRAINER', 'OWNER')
  @Get('trainer/check-ins')
  listTrainerCheckIns(
    @CurrentUser() user: AuthenticatedUser,
    @Query('clientId') clientId?: string,
    @Query('status') status?: string,
  ) {
    return this.trainerWorkspace.listTrainerCheckIns(user, clientId, status);
  }

  @Roles('TRAINER', 'OWNER')
  @Patch('trainer/check-ins/:id/review')
  reviewCheckIn(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: ReviewCheckInDto,
  ) {
    return this.trainerWorkspace.reviewCheckIn(user, id, dto);
  }

  @Roles('TRAINER', 'OWNER')
  @Get('trainer/program-templates')
  listProgramTemplates(@CurrentUser() user: AuthenticatedUser) {
    return this.trainerWorkspace.listProgramTemplates(user);
  }

  @Roles('TRAINER', 'OWNER')
  @Post('trainer/program-templates')
  createProgramTemplate(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateProgramTemplateDto,
  ) {
    return this.trainerWorkspace.createProgramTemplate(user, dto);
  }

  @Roles('TRAINER', 'OWNER')
  @Delete('trainer/program-templates/:id')
  deleteProgramTemplate(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.trainerWorkspace.deleteProgramTemplate(user, id);
  }

  @Roles('TRAINER')
  @Post('trainer/share-meal')
  async shareMealWithClient(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ShareMealWithClientDto,
  ) {
    return this.trainerWorkspace.shareMealWithClient(user, dto);
  }

  @Roles('TRAINER')
  @Post('trainer/share-recipe')
  async shareRecipeWithClient(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ShareRecipeWithClientDto,
  ) {
    return this.trainerWorkspace.shareRecipeWithClient(user, dto);
  }
}
