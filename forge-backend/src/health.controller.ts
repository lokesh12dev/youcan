import { Controller, Get } from '@nestjs/common';
import {
  isInstagramLiveEnabled,
  isOpenWaLiveEnabled,
  isOwnerConsoleEnabled,
  isPhase2Enabled,
} from './auth/auth.constants';
import { Public } from './auth/decorators';
import { PrismaService } from './prisma/prisma.service';

@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get()
  status() {
    // Preserves exact Stage 1 Member API health schema backward compatibility.
    return {
      status: 'ok',
      pilotPhase: 1,
      phase2WorkspacesEnabled: isPhase2Enabled(),
    };
  }

  @Public()
  @Get('ready')
  async readiness() {
    let databaseStatus: 'up' | 'down' = 'up';
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      databaseStatus = 'down';
    }

    return {
      status: databaseStatus === 'up' ? 'ok' : 'degraded',
      database: databaseStatus,
      pilotPhase: 1,
      phase2WorkspacesEnabled: isPhase2Enabled(),
      ownerConsoleEnabled: isOwnerConsoleEnabled(),
      openWaLiveEnabled: isOpenWaLiveEnabled(),
      instagramLiveEnabled: isInstagramLiveEnabled(),
    };
  }
}
