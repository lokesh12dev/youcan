import { Module } from '@nestjs/common';
import { OwnerModule } from '../owner/owner.module';
import { ForgeIntelligenceController } from './forge-intelligence.controller';
import { ForgeIntelligenceService } from './forge-intelligence.service';

@Module({
  imports: [OwnerModule],
  controllers: [ForgeIntelligenceController],
  providers: [ForgeIntelligenceService],
  exports: [ForgeIntelligenceService],
})
export class ForgeIntelligenceModule {}
