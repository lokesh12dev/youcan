import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { SpaceController } from './space.controller';
import { SpaceGateway } from './space.gateway';
import { TrainerWorkspaceService } from './trainer-workspace.service';

@Module({
  imports: [AuthModule],
  controllers: [SpaceController],
  providers: [SpaceGateway, TrainerWorkspaceService],
  exports: [TrainerWorkspaceService],
})
export class SpaceModule {}
