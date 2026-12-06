import { Module } from '@nestjs/common';
import { ExercisesController } from './exercises.controller';
import { ExercisesMediaService } from './exercises-media.service';

@Module({
  controllers: [ExercisesController],
  providers: [ExercisesMediaService],
  exports: [ExercisesMediaService],
})
export class ExercisesModule {}
