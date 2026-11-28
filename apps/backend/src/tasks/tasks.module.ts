import {
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Req,
  StreamableFile,
  UnprocessableEntityException,
  Header,
} from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { Prisma, TaskPriority, TaskStatus } from '@prisma/client';
import type { Request } from 'express';
import {
  CorrectTaskDurationDto,
  CreateTaskDto,
  StartTaskTimerDto,
  TaskExportQueryDto,
  TaskQueryDto,
  UpdateTaskDto,
} from '../common/dto.js';
import type { SessionUser } from '../common/types/session.types.js';
import { PrismaService } from '../database/prisma.service.js';

type Filters = Pick<TaskQueryDto, 'from' | 'to' | 'status' | 'priority'>;
const dayStartWib = (value: string) => {
  const [year, month, day] = value.slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day, -7));
};
const elapsedSeconds = (start: Date, end: Date) => Math.max(0, Math.floor((end.getTime() - start.getTime()) / 1000));
const csvCell = (value: unknown) => {
  const text = String(value ?? '');
  const safe = /^[\s]*[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
};

@Injectable()
export class TasksService {
  constructor(private readonly db: PrismaService) {}

  private where(userId: string, filters: Filters): Prisma.PersonalTaskWhereInput {
    if (filters.from && filters.to && filters.from > filters.to)
      throw new UnprocessableEntityException('Tanggal awal harus sebelum atau sama dengan tanggal akhir.');
    const start = filters.from ? dayStartWib(filters.from) : undefined;
    const end = filters.to ? new Date(dayStartWib(filters.to).getTime() + 86_400_000) : undefined;
    return {
      userId,
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.priority ? { priority: filters.priority } : {}),
      ...(start || end
        ? { scheduledStart: { ...(start ? { gte: start } : {}), ...(end ? { lt: end } : {}) } }
        : {}),
    };
  }

  private dueWhere(userId: string) {
    return this.db.$queryRaw<{ count: bigint }[]>`
      SELECT COUNT(*) AS count FROM personal_tasks
      WHERE user_id = ${userId} AND status <> 'DONE' AND reminder_minutes IS NOT NULL
        AND scheduled_start <= CURRENT_TIMESTAMP + reminder_minutes * INTERVAL '1 minute'
    `;
  }

  async list(user: SessionUser, query: TaskQueryDto) {
    const where = this.where(user.id, query);
    const skip = (query.page - 1) * query.limit;
    const [data, total, grouped, activeTimer, dueRows] = await Promise.all([
      this.db.personalTask.findMany({
        where,
        orderBy: [
          { scheduledStart: { sort: 'asc', nulls: 'last' } },
          { createdAt: 'desc' },
          { id: 'asc' },
        ],
        skip,
        take: query.limit,
      }),
      this.db.personalTask.count({ where }),
      this.db.personalTask.groupBy({ by: ['status'], where, _count: { _all: true } }),
      this.db.personalTask.findFirst({
        where: { userId: user.id, timerStartedAt: { not: null } },
      }),
      this.dueWhere(user.id),
    ]);
    const counts = Object.fromEntries(grouped.map((row) => [row.status, row._count._all])) as Record<TaskStatus, number>;
    return {
      data,
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.ceil(total / query.limit),
      summary: {
        unfinished: (counts.TODO ?? 0) + (counts.IN_PROGRESS ?? 0),
        inProgress: counts.IN_PROGRESS ?? 0,
        done: counts.DONE ?? 0,
      },
      activeTimer,
      dueCount: Number(dueRows[0]?.count ?? 0),
    };
  }

  async exportCsv(user: SessionUser, query: TaskQueryDto, locale: string) {
    const rows = await this.db.personalTask.findMany({
      where: this.where(user.id, query),
      orderBy: [{ scheduledStart: { sort: 'asc', nulls: 'last' } }, { createdAt: 'desc' }, { id: 'asc' }],
    });
    const english = locale === 'en-US';
    const statusLabel: Record<TaskStatus, string> = english
      ? { TODO: 'To Do', IN_PROGRESS: 'In Progress', DONE: 'Done' }
      : { TODO: 'Belum dikerjakan', IN_PROGRESS: 'Sedang dikerjakan', DONE: 'Selesai' };
    const priorityLabel: Record<TaskPriority, string> = english
      ? { LOW: 'Low', MEDIUM: 'Medium', HIGH: 'High' }
      : { LOW: 'Rendah', MEDIUM: 'Sedang', HIGH: 'Tinggi' };
    const headers = english
      ? ['Title', 'Source URL', 'Scheduled start', 'Scheduled end', 'Actual duration (seconds)', 'Status', 'Priority']
      : ['Judul', 'URL sumber', 'Mulai terjadwal', 'Selesai terjadwal', 'Durasi aktual (detik)', 'Status', 'Prioritas'];
    const lines = [
      headers,
      ...rows.map((task) => [
        task.title,
        task.sourceUrl ?? '',
        task.scheduledStart?.toISOString() ?? '',
        task.scheduledEnd?.toISOString() ?? '',
        task.actualDurationSeconds + (task.timerStartedAt ? elapsedSeconds(task.timerStartedAt, new Date()) : 0),
        statusLabel[task.status],
        priorityLabel[task.priority],
      ]),
    ];
    return `\uFEFF${lines.map((line) => line.map(csvCell).join(',')).join('\r\n')}`;
  }

  private validateSchedule(start: Date | null, end: Date | null, reminder: number | null) {
    if ((start === null) !== (end === null))
      throw new UnprocessableEntityException('Isi jadwal mulai dan selesai, atau kosongkan keduanya.');
    if (start && end && start >= end)
      throw new UnprocessableEntityException('Waktu selesai harus setelah waktu mulai.');
    if (reminder !== null && !start)
      throw new UnprocessableEntityException('Jadwalkan waktu mulai sebelum menambahkan pengingat.');
  }

  async create(dto: CreateTaskDto, user: SessionUser) {
    const start = dto.scheduled_start ? new Date(dto.scheduled_start) : null;
    const end = dto.scheduled_end ? new Date(dto.scheduled_end) : null;
    const reminder = dto.reminder_minutes ?? null;
    this.validateSchedule(start, end, reminder);
    return this.db.personalTask.create({
      data: {
        userId: user.id,
        title: dto.title,
        sourceUrl: dto.source_url ?? null,
        scheduledStart: start,
        scheduledEnd: end,
        priority: dto.priority ?? TaskPriority.MEDIUM,
        reminderMinutes: reminder,
      },
    });
  }

  async update(id: string, dto: UpdateTaskDto, user: SessionUser) {
    const current = await this.db.personalTask.findFirst({ where: { id, userId: user.id } });
    if (!current) throw new NotFoundException('Task tidak ditemukan.');
    const start = dto.scheduled_start === undefined ? current.scheduledStart : dto.scheduled_start ? new Date(dto.scheduled_start) : null;
    const end = dto.scheduled_end === undefined ? current.scheduledEnd : dto.scheduled_end ? new Date(dto.scheduled_end) : null;
    const reminder = dto.reminder_minutes === undefined ? current.reminderMinutes : dto.reminder_minutes;
    this.validateSchedule(start, end, reminder);
    const scheduleChanged =
      start?.getTime() !== current.scheduledStart?.getTime() || reminder !== current.reminderMinutes;
    const data: Prisma.PersonalTaskUpdateInput = {
      ...(dto.title !== undefined ? { title: dto.title } : {}),
      ...(dto.source_url !== undefined ? { sourceUrl: dto.source_url } : {}),
      ...(dto.priority !== undefined ? { priority: dto.priority } : {}),
      ...(dto.scheduled_start !== undefined || dto.scheduled_end !== undefined
        ? { scheduledStart: start, scheduledEnd: end }
        : {}),
      ...(dto.reminder_minutes !== undefined || start === null ? { reminderMinutes: reminder } : {}),
      ...(scheduleChanged ? { reminderNotifiedAt: null } : {}),
    };
    return this.db.personalTask.updateMany({ where: { id, userId: user.id }, data }).then(async (result) => {
      if (!result.count) throw new NotFoundException('Task tidak ditemukan.');
      return (await this.db.personalTask.findUnique({ where: { id } }))!;
    });
  }

  async remove(id: string, user: SessionUser) {
    const result = await this.db.personalTask.deleteMany({ where: { id, userId: user.id } });
    if (!result.count) throw new NotFoundException('Task tidak ditemukan.');
    return { ok: true };
  }

  async startTimer(id: string, dto: StartTaskTimerDto, user: SessionUser) {
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${user.id} FOR UPDATE`;
      const now = new Date();
      const task = await tx.personalTask.findFirst({ where: { id, userId: user.id } });
      if (!task) throw new NotFoundException('Task tidak ditemukan.');
      if (task.status === TaskStatus.DONE) throw new ConflictException('Buka kembali task sebelum memulainya.');
      const current = await tx.personalTask.findFirst({ where: { userId: user.id, timerStartedAt: { not: null } } });
      if (current?.id === id) return task;
      if (current && !dto.pause_current)
        throw new ConflictException('Timer task lain sedang berjalan. Jeda dulu sebelum memulai task ini.');
      if (current?.timerStartedAt)
        await tx.personalTask.update({
          where: { id: current.id },
          data: {
            actualDurationSeconds: { increment: elapsedSeconds(current.timerStartedAt, now) },
            timerStartedAt: null,
          },
        });
      return tx.personalTask.update({
        where: { id },
        data: { status: TaskStatus.IN_PROGRESS, timerStartedAt: now },
      });
    });
  }

  async pauseTimer(id: string, user: SessionUser) {
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${user.id} FOR UPDATE`;
      const now = new Date();
      const task = await tx.personalTask.findFirst({ where: { id, userId: user.id } });
      if (!task) throw new NotFoundException('Task tidak ditemukan.');
      if (!task.timerStartedAt) throw new ConflictException('Timer task ini sedang tidak berjalan.');
      return tx.personalTask.update({
        where: { id },
        data: {
          actualDurationSeconds: { increment: elapsedSeconds(task.timerStartedAt, now) },
          timerStartedAt: null,
        },
      });
    });
  }

  async complete(id: string, user: SessionUser) {
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${user.id} FOR UPDATE`;
      const now = new Date();
      const task = await tx.personalTask.findFirst({ where: { id, userId: user.id } });
      if (!task) throw new NotFoundException('Task tidak ditemukan.');
      if (task.status === TaskStatus.DONE) return task;
      return tx.personalTask.update({
        where: { id },
        data: {
          status: TaskStatus.DONE,
          completedAt: now,
          timerStartedAt: null,
          ...(task.timerStartedAt
            ? { actualDurationSeconds: { increment: elapsedSeconds(task.timerStartedAt, now) } }
            : {}),
        },
      });
    });
  }

  async reopen(id: string, user: SessionUser) {
    const result = await this.db.personalTask.updateMany({
      where: { id, userId: user.id },
      data: { status: TaskStatus.TODO, completedAt: null, timerStartedAt: null },
    });
    if (!result.count) throw new NotFoundException('Task tidak ditemukan.');
    return this.db.personalTask.findUnique({ where: { id } });
  }

  async correctDuration(id: string, dto: CorrectTaskDurationDto, user: SessionUser) {
    const result = await this.db.personalTask.updateMany({
      where: { id, userId: user.id, timerStartedAt: null },
      data: { actualDurationSeconds: dto.actual_duration_seconds },
    });
    if (!result.count) {
      const task = await this.db.personalTask.findFirst({ where: { id, userId: user.id } });
      if (!task) throw new NotFoundException('Task tidak ditemukan.');
      throw new ConflictException('Jeda timer sebelum mengoreksi durasi aktual.');
    }
    return this.db.personalTask.findUnique({ where: { id } });
  }

  async checkReminders(user: SessionUser) {
    return this.db.$transaction(async (tx) => {
      const data = await tx.$queryRaw<{ id: string; title: string; scheduledStart: Date }[]>`
        UPDATE personal_tasks
        SET reminder_notified_at = CURRENT_TIMESTAMP
        WHERE id IN (
          SELECT id FROM personal_tasks
          WHERE user_id = ${user.id} AND status <> 'DONE'
            AND reminder_minutes IS NOT NULL AND reminder_notified_at IS NULL
            AND scheduled_start <= CURRENT_TIMESTAMP + reminder_minutes * INTERVAL '1 minute'
          FOR UPDATE SKIP LOCKED
        )
        RETURNING id, title, scheduled_start AS "scheduledStart"
      `;
      const dueRows = await tx.$queryRaw<{ count: bigint }[]>`
        SELECT COUNT(*) AS count FROM personal_tasks
        WHERE user_id = ${user.id} AND status <> 'DONE' AND reminder_minutes IS NOT NULL
          AND scheduled_start <= CURRENT_TIMESTAMP + reminder_minutes * INTERVAL '1 minute'
      `;
      return { data, dueCount: Number(dueRows[0]?.count ?? 0) };
    });
  }
}

@ApiTags('Tasks')
@ApiCookieAuth()
@Controller()
export class TasksController {
  constructor(private readonly tasks: TasksService) {}

  @Get('tasks') list(@Query() query: TaskQueryDto, @Req() req: Request) {
    return this.tasks.list(req.authUser!, query);
  }

  @Get('tasks/export.csv')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="lapor-ya-tasks.csv"')
  async export(@Query() query: TaskExportQueryDto, @Req() req: Request) {
    return new StreamableFile(Buffer.from(await this.tasks.exportCsv(req.authUser!, query, query.locale ?? 'id-ID'), 'utf8'));
  }

  @Post('tasks/reminders/check') checkReminders(@Req() req: Request) {
    return this.tasks.checkReminders(req.authUser!);
  }

  @Post('tasks') create(@Body() dto: CreateTaskDto, @Req() req: Request) {
    return this.tasks.create(dto, req.authUser!);
  }

  @Patch('tasks/:id') update(@Param('id') id: string, @Body() dto: UpdateTaskDto, @Req() req: Request) {
    return this.tasks.update(id, dto, req.authUser!);
  }

  @Delete('tasks/:id') remove(@Param('id') id: string, @Req() req: Request) {
    return this.tasks.remove(id, req.authUser!);
  }

  @Post('tasks/:id/timer/start') startTimer(@Param('id') id: string, @Body() dto: StartTaskTimerDto, @Req() req: Request) {
    return this.tasks.startTimer(id, dto, req.authUser!);
  }

  @Post('tasks/:id/timer/pause') pauseTimer(@Param('id') id: string, @Req() req: Request) {
    return this.tasks.pauseTimer(id, req.authUser!);
  }

  @Post('tasks/:id/complete') complete(@Param('id') id: string, @Req() req: Request) {
    return this.tasks.complete(id, req.authUser!);
  }

  @Post('tasks/:id/reopen') reopen(@Param('id') id: string, @Req() req: Request) {
    return this.tasks.reopen(id, req.authUser!);
  }

  @Patch('tasks/:id/duration') correctDuration(
    @Param('id') id: string,
    @Body() dto: CorrectTaskDurationDto,
    @Req() req: Request,
  ) {
    return this.tasks.correctDuration(id, dto, req.authUser!);
  }
}

@Module({ controllers: [TasksController], providers: [TasksService] })
export class TasksModule {}
