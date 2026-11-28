import { Controller, Get, Module, Param, Req } from '@nestjs/common';
import { ApiOperation, ApiTags, ApiCookieAuth } from '@nestjs/swagger';
import type { Request } from 'express';
import { Role } from '@prisma/client';
import { Roles } from '../common/decorators/roles.decorator.js';
import { ApiErrors } from '../common/decorators/api-errors.decorator.js';
import { ActivityService } from './activity.service.js';
export { ActivityService } from './activity.service.js';
@ApiTags('activity')
@ApiErrors()
@ApiCookieAuth()
@Controller()
export class ActivityController {
  constructor(private readonly activity: ActivityService) {}
  @Get('tickets/:id/activities')
  @ApiOperation({ summary: 'Riwayat perubahan tiket' })
  list(@Param('id') id: string, @Req() req: Request) {
    return this.activity.list(id, req.authUser!);
  }
  @Get('activities')
  @Roles(Role.ADMIN, Role.IT_SUPPORT)
  @ApiOperation({ summary: 'Aktivitas terbaru organisasi' })
  recent() {
    return this.activity.recent();
  }
}
@Module({
  controllers: [ActivityController],
  providers: [ActivityService],
  exports: [ActivityService],
})
export class ActivityModule {}
