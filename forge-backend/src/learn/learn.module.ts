import { Module } from '@nestjs/common';
import { LearnController } from './learn.controller';
import { NutritionAiService } from './nutrition-ai.service';

@Module({
  controllers: [LearnController],
  providers: [NutritionAiService],
  exports: [NutritionAiService],
})
export class LearnModule {}
