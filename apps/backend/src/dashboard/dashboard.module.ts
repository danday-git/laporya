import { BadRequestException, Controller, Get, Injectable, Module, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { ApiCookieAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { Role, type TicketPriority } from '@prisma/client';
import { PrismaService } from '../database/prisma.service.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { ApiErrors } from '../common/decorators/api-errors.decorator.js';
import { weekBounds } from '../common/workflow.js';
import { ticketInclude } from '../tickets/ticket.module.js';

@Injectable()
export class DashboardService {
  constructor(private readonly db: PrismaService) {}
  /** Calculate live counts, ISO-week resolutions and UTC daily volume for the chosen interval. */
  async summary(userId = '', days = 7) {
    const now = new Date();
    const { start, end } = weekBounds(now);
    const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const since = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - days + 1));
    const [open, inProgress, resolvedThisWeek, average, volume, recent, activities, priorities] =
      await this.db.$transaction([
        this.db.ticket.count({ where: { status: 'OPEN' } }),
        this.db.ticket.count({ where: { status: 'IN_PROGRESS' } }),
        this.db.ticket.count({ where: { resolvedAt: { gte: start, lt: end } } }),
        this.db.$queryRaw<
          { hours: number | null }[]
        >`SELECT AVG(EXTRACT(EPOCH FROM (resolved_at - created_at)) / 3600)::float8 AS hours FROM tickets WHERE status = 'RESOLVED' AND resolved_at >= created_at`,
        this.db.$queryRaw<
          { day: string; created: bigint; resolved: bigint }[]
        >`SELECT to_char(d, 'YYYY-MM-DD') AS day, (SELECT count(*) FROM tickets WHERE created_at >= d AND created_at < d + interval '1 day') AS created, (SELECT count(*) FROM tickets WHERE resolved_at >= d AND resolved_at < d + interval '1 day') AS resolved FROM generate_series((${since}::timestamptz AT TIME ZONE 'UTC'), (${today}::timestamptz AT TIME ZONE 'UTC'), interval '1 day') d ORDER BY d`,
        this.db.ticket.findMany({
          take: 10,
          include: { ...ticketInclude, reads: { where: { userId }, select: { isUnread: true } } },
          orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        }),
        this.db.ticketActivity.findMany({
          take: 6,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          include: {
            actor: { select: { name: true } },
            ticket: { select: { id: true, ticketNumber: true, subject: true } },
          },
        }),
        this.db.$queryRaw<{ priority: TicketPriority; count: number }[]>`
          SELECT priority, count(*)::int AS count
          FROM tickets WHERE status IN ('OPEN', 'IN_PROGRESS') GROUP BY priority
        `,
      ]);
    return {
      open,
      inProgress,
      resolvedThisWeek,
      averageResolution: average[0]?.hours ?? null,
      activeByPriority: priorities,
      weeklyVolume: volume.map((v) => ({
        day: v.day,
        created: Number(v.created),
        resolved: Number(v.resolved),
      })),
      recentTickets: recent.map(({ reads, ...ticket }) => ({
        ...ticket,
        isUnread: !reads.length || reads[0].isUnread,
      })),
      activities,
      weekStart: start,
      weekEnd: end,
    };
  }
}
@ApiTags('dashboard')
@ApiErrors()
@ApiCookieAuth()
@Roles(Role.IT_SUPPORT, Role.ADMIN)
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}
  @Get('summary')
  @ApiOperation({ summary: 'Ringkasan operasional dari data aktual' })
  @ApiQuery({ name: 'days', required: false, enum: ['7', '14', '30'], description: 'Jumlah hari volume tiket (UTC), default 7.' })
  summary(@Req() req: Request, @Query('days') days = '7') {
    if (!['7', '14', '30'].includes(days)) throw new BadRequestException('Rentang volume tiket tidak valid.');
    return this.dashboard.summary(req.authUser!.id, Number(days));
  }
}
@Module({ controllers: [DashboardController], providers: [DashboardService] })
export class DashboardModule {}
