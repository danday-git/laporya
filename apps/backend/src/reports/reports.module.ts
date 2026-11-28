import { Controller, Get, Injectable, Module, Query, UnprocessableEntityException } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Prisma, Role, TicketPriority, TicketStatus } from '@prisma/client';
import { IsDateString, Matches } from 'class-validator';
import { ApiErrors } from '../common/decorators/api-errors.decorator.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { PrismaService } from '../database/prisma.service.js';
import { WorkspaceSettingsModule, WorkspaceSettingsService } from '../settings/settings.module.js';

export class WeeklyReportQueryDto {
  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  from!: string;

  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  to!: string;
}

const dayMs = 24 * 60 * 60 * 1000;
const monday = (date: Date) => {
  const value = new Date(date);
  value.setUTCHours(0, 0, 0, 0);
  value.setUTCDate(value.getUTCDate() - ((value.getUTCDay() + 6) % 7));
  return value;
};
const percentage = (met: number, total: number) => (total ? Math.round((met / total) * 100) : null);
const count = (value: bigint | number | null | undefined) => Number(value ?? 0);

@Injectable()
export class ReportsService {
  constructor(
    private readonly db: PrismaService,
    private readonly workspaceSettings: WorkspaceSettingsService,
  ) {}

  async weekly(from: string, to: string) {
    const fromAt = new Date(`${from}T00:00:00+07:00`);
    const until = new Date(`${to}T00:00:00+07:00`);
    until.setUTCDate(until.getUTCDate() + 1);
    if (!Number.isFinite(fromAt.getTime()) || !Number.isFinite(until.getTime()) || fromAt >= until)
      throw new UnprocessableEntityException('Pilih rentang tanggal laporan yang valid.');
    if (until.getTime() - fromAt.getTime() > 366 * dayMs)
      throw new UnprocessableEntityException('Rentang laporan maksimal 366 hari.');

    const policy = await this.workspaceSettings.getSla();
    const policyByPriority = Object.fromEntries(policy.targets.map((target) => [target.priority, target])) as Record<
      TicketPriority,
      (typeof policy.targets)[number]
    >;
    const firstWeek = monday(new Date(`${from}T00:00:00.000Z`));
    const lastWeek = monday(new Date(`${to}T00:00:00.000Z`));

    const [weekly, statusCounts, resolvedMetrics, responseMetrics] = await this.db.$transaction(
      (tx) => Promise.all([
      tx.$queryRaw<{ week: string; created: bigint; resolved: bigint }[]>`
        SELECT to_char(bucket.week_start, 'YYYY-MM-DD') AS week,
          (
            SELECT count(*) FROM tickets t
            WHERE t.created_at >= (bucket.week_start - interval '7 hours')
              AND t.created_at < (bucket.week_start + interval '1 week' - interval '7 hours')
              AND t.created_at >= (${fromAt}::timestamptz AT TIME ZONE 'UTC') AND t.created_at < (${until}::timestamptz AT TIME ZONE 'UTC')
          ) AS created,
          (
            SELECT count(*) FROM ticket_resolutions r
            WHERE r.resolved_at >= (bucket.week_start - interval '7 hours')
              AND r.resolved_at < (bucket.week_start + interval '1 week' - interval '7 hours')
              AND r.resolved_at >= (${fromAt}::timestamptz AT TIME ZONE 'UTC') AND r.resolved_at < (${until}::timestamptz AT TIME ZONE 'UTC')
          ) AS resolved
        FROM generate_series((${firstWeek}::timestamptz AT TIME ZONE 'UTC'), (${lastWeek}::timestamptz AT TIME ZONE 'UTC'), interval '1 week') AS bucket(week_start)
        ORDER BY bucket.week_start
      `,
      tx.ticket.groupBy({
        by: ['status'],
        where: { createdAt: { gte: fromAt, lt: until } },
        _count: { _all: true },
      }),
      tx.$queryRaw<
        { total: bigint; within_target: bigint; average_hours: number | null }[]
      >`
        SELECT count(*) AS total,
          count(*) FILTER (WHERE r.resolved_at <= t.created_at +
            CASE r.priority::text
              WHEN 'LOW' THEN ${policyByPriority.LOW.resolutionHours}
              WHEN 'MEDIUM' THEN ${policyByPriority.MEDIUM.resolutionHours}
              WHEN 'HIGH' THEN ${policyByPriority.HIGH.resolutionHours}
              ELSE ${policyByPriority.URGENT.resolutionHours}
            END * interval '1 hour') AS within_target,
          avg(extract(epoch FROM (r.resolved_at - t.created_at)) / 3600)::float8 AS average_hours
        FROM ticket_resolutions r JOIN tickets t ON t.id = r.ticket_id
        WHERE r.resolved_at >= (${fromAt}::timestamptz AT TIME ZONE 'UTC') AND r.resolved_at < (${until}::timestamptz AT TIME ZONE 'UTC')
      `,
      policy.enabled
        ? tx.$queryRaw<
            { total: bigint; responded: bigint; within_target: bigint; overdue: bigint; waiting: bigint; unknown: bigint }[]
          >`
            WITH measured AS (
              SELECT t.id, t.priority, t.created_at,
                CASE WHEN bool_or(c.id IS NOT NULL AND c.author_role_at_creation IS NULL) THEN NULL
                  ELSE min(c.created_at) FILTER (WHERE c.author_role_at_creation::text IN ('ADMIN', 'IT_SUPPORT')) END AS first_response_at,
                bool_or(c.id IS NOT NULL AND c.author_role_at_creation IS NULL) AS unknown_role
              FROM tickets t
              LEFT JOIN comments c ON c.ticket_id = t.id
              WHERE t.created_at >= (${fromAt}::timestamptz AT TIME ZONE 'UTC') AND t.created_at < (${until}::timestamptz AT TIME ZONE 'UTC')
              GROUP BY t.id
            )
            SELECT count(*) AS total,
              count(*) FILTER (WHERE unknown_role) AS unknown,
              count(*) FILTER (WHERE first_response_at IS NOT NULL) AS responded,
              count(*) FILTER (WHERE first_response_at IS NOT NULL AND first_response_at <= created_at +
                CASE priority::text
                  WHEN 'LOW' THEN ${policyByPriority.LOW.firstResponseHours}
                  WHEN 'MEDIUM' THEN ${policyByPriority.MEDIUM.firstResponseHours}
                  WHEN 'HIGH' THEN ${policyByPriority.HIGH.firstResponseHours}
                  ELSE ${policyByPriority.URGENT.firstResponseHours}
                END * interval '1 hour') AS within_target,
              count(*) FILTER (WHERE NOT unknown_role AND first_response_at IS NULL AND (now() AT TIME ZONE 'UTC') > created_at +
                CASE priority::text
                  WHEN 'LOW' THEN ${policyByPriority.LOW.firstResponseHours}
                  WHEN 'MEDIUM' THEN ${policyByPriority.MEDIUM.firstResponseHours}
                  WHEN 'HIGH' THEN ${policyByPriority.HIGH.firstResponseHours}
                  ELSE ${policyByPriority.URGENT.firstResponseHours}
                END * interval '1 hour') AS overdue,
              count(*) FILTER (WHERE NOT unknown_role AND first_response_at IS NULL AND (now() AT TIME ZONE 'UTC') <= created_at +
                CASE priority::text
                  WHEN 'LOW' THEN ${policyByPriority.LOW.firstResponseHours}
                  WHEN 'MEDIUM' THEN ${policyByPriority.MEDIUM.firstResponseHours}
                  WHEN 'HIGH' THEN ${policyByPriority.HIGH.firstResponseHours}
                  ELSE ${policyByPriority.URGENT.firstResponseHours}
                END * interval '1 hour') AS waiting
            FROM measured
          `
        : Promise.resolve(null),
      ]),
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );

    const totalResolved = count(resolvedMetrics[0]?.total);
    const resolvedWithinTarget = count(resolvedMetrics[0]?.within_target);
    const response = responseMetrics?.[0];
    const responseTotal = count(response?.responded);
    const responseWithinTarget = count(response?.within_target);
    const statusMap = Object.fromEntries(statusCounts.map((row) => [row.status, row._count._all]));

    return {
      from,
      to,
      created: statusCounts.reduce((sum, row) => sum + row._count._all, 0),
      resolved: totalResolved,
      averageResolutionHours: resolvedMetrics[0]?.average_hours ?? null,
      statusCounts: (Object.keys(TicketStatus) as TicketStatus[]).map((status) => ({
        status,
        count: statusMap[status] ?? 0,
      })),
      weekly: weekly.map((row) => ({ week: row.week, created: count(row.created), resolved: count(row.resolved) })),
      sla: {
        enabled: policy.enabled,
        response: response
          ? {
              tracked: count(response.total),
              responded: responseTotal,
              withinTarget: responseWithinTarget,
              breached: responseTotal - responseWithinTarget,
              overdue: count(response.overdue),
              waiting: count(response.waiting),
              unknown: count(response.unknown),
              attainmentPercent: percentage(responseWithinTarget, responseTotal + count(response.overdue)),
            }
          : null,
        resolution: policy.enabled
          ? {
              resolved: totalResolved,
              withinTarget: resolvedWithinTarget,
              breached: totalResolved - resolvedWithinTarget,
              attainmentPercent: percentage(resolvedWithinTarget, totalResolved),
            }
          : null,
      },
      targets: policy.targets,
    };
  }
}

@ApiTags('reports')
@ApiErrors()
@ApiCookieAuth()
@Roles(Role.IT_SUPPORT, Role.ADMIN)
@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get('weekly')
  @ApiOperation({ summary: 'Laporan volume dan penyelesaian tiket mingguan' })
  weekly(@Query() query: WeeklyReportQueryDto) {
    return this.reports.weekly(query.from, query.to);
  }
}

@Module({ imports: [WorkspaceSettingsModule], controllers: [ReportsController], providers: [ReportsService] })
export class ReportsModule {}
