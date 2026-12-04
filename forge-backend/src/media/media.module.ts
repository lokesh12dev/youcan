import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { CloudinaryMediaProvider } from './cloudinary-media.provider';
import { MediaController } from './media.controller';
import { MediaService } from './media.service';
import { LocalMediaProvider } from './media-storage';

@Module({
  imports: [AuthModule],
  controllers: [MediaController],
  providers: [MediaService, LocalMediaProvider, CloudinaryMediaProvider],
})
export class MediaModule {}
