import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { ApiOperation, ApiTags, ApiResponse } from '@nestjs/swagger';
import { Public } from '../common/decorators/public.decorator.js';
import { ImageStorageService } from '../comments/image-storage.service.js';

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(private readonly db: PrismaService, private readonly images: ImageStorageService) {}
  /**
   * Health check endpoint — unauthenticated.
   * Digunakan oleh Docker health check dan monitoring.
   */
  @Public()
  @Get()
  @ApiOperation({ summary: 'Health check' })
  @ApiResponse({ status: 200, description: 'Database dan penyimpanan gambar tersedia.' })
  @ApiResponse({ status: 503, description: 'Salah satu penyimpanan belum tersedia.' })
  async check() {
    try {
      await this.db.$queryRaw`SELECT 1`;
    } catch {
      throw new ServiceUnavailableException('Database belum tersedia.');
    }
    try {
      await this.images.checkWritable();
    } catch {
      throw new ServiceUnavailableException('Penyimpanan gambar belum tersedia.');
    }
    return {
      status: 'ok',
      timestamp: new Date().toISOString(),
    };
  }
}
