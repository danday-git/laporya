import { Module } from '@nestjs/common';
import { HealthController } from './health.controller.js';
import { ImageUploadModule } from '../comments/image-upload.js';

@Module({
  imports: [ImageUploadModule],
  controllers: [HealthController],
})
export class HealthModule {}
