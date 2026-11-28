import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { normalizeIp, ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { APP_GUARD } from '@nestjs/core';
import type { Request } from 'express';
import { appConfig } from './config/app.config.js';
import { envValidationSchema } from './config/env.validation.js';
import { HealthModule } from './health/health.module.js';
import { AuthGuard } from './common/guards/auth.guard.js';
import { RolesGuard } from './common/guards/roles.guard.js';
import { DemoGuard } from './demo/demo.guard.js';
import { DatabaseModule } from './database/prisma.service.js';
import { AuthModule } from './auth/auth.module.js';
import { TicketModule } from './tickets/ticket.module.js';
import { CommentModule } from './comments/comment.module.js';
import { ActivityModule } from './activity/activity.module.js';
import { DashboardModule } from './dashboard/dashboard.module.js';
import { UserModule } from './users/user.module.js';
import { CategoryModule } from './categories/category.module.js';
import { NotificationModule } from './notifications/notifications.module.js';
import { GroupsModule } from './groups/groups.module.js';
import { FollowupModule } from './followup/followup.module.js';
import { WorkspaceSettingsModule } from './settings/settings.module.js';
import { ReportsModule } from './reports/reports.module.js';
import { TasksModule } from './tasks/tasks.module.js';
import { ChatModule } from './chat/chat.module.js';

@Module({
  imports: [
    // Global config dengan validasi environment variables
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['../../.env.local', '../../.env', '.env'],
      load: [appConfig],
      validationSchema: envValidationSchema,
      validationOptions: {
        allowUnknown: true,
        abortEarly: false,
      },
    }),

    ThrottlerModule.forRoot({
      throttlers: [{
        ttl: 60_000,
        limit: (context) => context.switchToHttp().getRequest<Request>().authUser ? 240 : 100,
      }],
      getTracker: (raw) => {
        const request = raw as Request;
        const userId = request.authUser?.id;
        return userId ? `account:${userId}` : `ip:${normalizeIp(request.ip ?? request.socket.remoteAddress ?? '')}`;
      },
    }),

    // Health check endpoint
    HealthModule,
    DatabaseModule,
    AuthModule,
    TicketModule,
    CommentModule,
    ActivityModule,
    DashboardModule,
    UserModule,
    CategoryModule,
    NotificationModule,
    GroupsModule,
    FollowupModule,
    WorkspaceSettingsModule,
    ReportsModule,
    TasksModule,
    ChatModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    // AuthGuard global — semua endpoint perlu session kecuali @Public()
    {
      provide: APP_GUARD,
      useClass: AuthGuard,
    },
    // RolesGuard global — dijalankan setelah AuthGuard
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
    // DemoGuard global — tidak berbuat apa pun kecuali PUBLIC_DEMO=true
    {
      provide: APP_GUARD,
      useClass: DemoGuard,
    },
  ],
})
export class AppModule {}
