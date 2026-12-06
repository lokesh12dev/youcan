import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthModule } from './auth/auth.module';
import {
  JwtAuthGuard,
  PilotFeatureGuard,
  RateLimitGuard,
  RolesGuard,
} from './auth/guards';
import { ExercisesModule } from './exercises/exercises.module';
import { FormModule } from './form/form.module';
import { GymsModule } from './gyms/gyms.module';
import { HealthController } from './health.controller';
import { ForgeIntelligenceModule } from './intelligence/forge-intelligence.module';
import { LearnModule } from './learn/learn.module';
import { MediaModule } from './media/media.module';
import { OwnerModule } from './owner/owner.module';
import { PrismaModule } from './prisma/prisma.module';
import { SpaceModule } from './space/space.module';
import { WorkoutsModule } from './workouts/workouts.module';

@Module({
  imports: [
    PrismaModule,
    AuthModule,
    ExercisesModule,
    FormModule,
    GymsModule,
    LearnModule,
    MediaModule,
    WorkoutsModule,
    OwnerModule,
    ForgeIntelligenceModule,
    SpaceModule,
  ],
  controllers: [HealthController],
  providers: [
    { provide: APP_GUARD, useClass: RateLimitGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: PilotFeatureGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
