import { Controller, Get } from '@nestjs/common';
import { isPhase2Enabled } from './auth/auth.constants';
import { Public } from './auth/decorators';

@Controller('health')
export class HealthController {
  @Public()
  @Get()
  status() {
    return {
      status: 'ok',
      pilotPhase: 1,
      phase2WorkspacesEnabled: isPhase2Enabled(),
    };
  }
}
