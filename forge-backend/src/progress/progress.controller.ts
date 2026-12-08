import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { AuthenticatedUser, CurrentUser } from '../auth/decorators';
import { UpsertBodyMeasurementDto } from './progress.dto';
import { ProgressService } from './progress.service';

@Controller('progress')
export class ProgressController {
  constructor(private readonly progressService: ProgressService) {}

  @Get('measurements')
  listMeasurements(
    @CurrentUser() user: AuthenticatedUser,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('limit') limit?: string,
  ) {
    return this.progressService.listMeasurements(
      user.userId,
      from,
      to,
      limit ? Number(limit) : undefined,
    );
  }

  @Post('measurements')
  upsertMeasurement(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpsertBodyMeasurementDto,
  ) {
    return this.progressService.upsertMeasurement(user.userId, dto);
  }

  @Delete('measurements/:id')
  deleteMeasurement(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.progressService.deleteMeasurement(user.userId, id);
  }

  @Get('nutrition')
  nutritionSummary(
    @CurrentUser() user: AuthenticatedUser,
    @Query('days') days?: string,
  ) {
    return this.progressService.nutritionSummary(
      user.userId,
      days ? Number(days) : undefined,
    );
  }
}
