import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { SpaceController } from './space.controller';
import { SpaceGateway } from './space.gateway';

@Module({
  imports: [AuthModule],
  controllers: [SpaceController],
  providers: [SpaceGateway],
})
export class SpaceModule {}
