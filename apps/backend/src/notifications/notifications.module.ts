import { Controller, Get, Injectable, Module, NotFoundException, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service.js';
import type { SessionUser } from '../common/types/session.types.js';
import { visibleTickets } from '../common/ticket-access.js';
import { CursorQueryDto } from '../common/dto.js';

@Injectable()
export class NotificationService {
  constructor(private readonly db: PrismaService) {}

  create(
    tx: Prisma.TransactionClient,
    notification: {
      recipientId: string;
      actorId: string;
      ticketId: string;
      kind: string;
      title: string;
      message: string;
    },
  ) {
    return tx.notification.create({ data: notification });
  }

  private visible(user: SessionUser): Prisma.NotificationWhereInput {
    return { recipientId: user.id, OR: [
      { ticketId: { not: null }, ticket: visibleTickets(user) },
      { chatEvent: { thread: { ownerId: { not: null }, deletedAt: null, members: { some: { userId: user.id } } } } },
    ] };
  }

  private async collectChatReminders(userId: string) {
    await this.db.$executeRaw`
      WITH due AS (
        SELECT e.id, e.title, t.title AS group_title
        FROM chat_events e
        JOIN chat_threads t ON t.id = e.thread_id
        JOIN chat_members m ON m.thread_id = t.id AND m.user_id = ${userId}
        WHERE t.deleted_at IS NULL AND t.owner_id IS NOT NULL
          AND e.reminder_at <= (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')
          AND e.ends_at > (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')
          AND (e.notify_all OR ${userId} = ANY(e.recipient_ids))
          AND NOT EXISTS (
            SELECT 1 FROM notifications n WHERE n.chat_event_id = e.id AND n.recipient_id = ${userId}
          )
        ORDER BY e.id
        FOR SHARE OF e
      )
      INSERT INTO notifications (id, kind, title, message, created_at, recipient_id, chat_event_id)
      SELECT gen_random_uuid()::text, 'CHAT_EVENT_REMINDER', title, group_title, CURRENT_TIMESTAMP AT TIME ZONE 'UTC', ${userId}, id
      FROM due
      ON CONFLICT (chat_event_id, recipient_id) DO NOTHING
    `;
  }

  async list(user: SessionUser, cursor?: string) {
    if (!cursor) await this.collectChatReminders(user.id);
    const where = this.visible(user);
    if (cursor && !(await this.db.notification.findFirst({ where: { ...where, id: cursor }, select: { id: true } })))
      throw new NotFoundException('Notifikasi tidak ditemukan. Muat ulang daftar.');
    const [data, unreadCount] = await Promise.all([
      this.db.notification.findMany({
        where,
        include: {
          ticket: { select: { id: true, ticketNumber: true, subject: true } },
          chatEvent: { select: { id: true, threadId: true, title: true, startsAt: true, thread: { select: { title: true } } } },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 31,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      }),
      this.db.notification.count({ where: { ...where, readAt: null } }),
    ]);
    return { data: data.slice(0, 30), unreadCount, nextCursor: data.length > 30 ? data[29].id : null };
  }

  async markRead(id: string, user: SessionUser) {
    await this.db.notification.updateMany({
      where: { ...this.visible(user), id, readAt: null },
      data: { readAt: new Date() },
    });
    return { ok: true };
  }

  async markAllRead(user: SessionUser) {
    const result = await this.db.notification.updateMany({
      where: { ...this.visible(user), readAt: null },
      data: { readAt: new Date() },
    });
    return { updated: result.count };
  }
}

@ApiTags('notifications')
@ApiCookieAuth()
@Controller('notifications')
export class NotificationController {
  constructor(private readonly notifications: NotificationService) {}

  @Get()
  @ApiOperation({ summary: 'Daftar notifikasi pengguna dan jumlah belum dibaca' })
  list(@Req() req: Request, @Query() query: CursorQueryDto) {
    return this.notifications.list(req.authUser!, query.cursor);
  }

  @Patch(':id/read')
  @ApiOperation({ summary: 'Tandai notifikasi sudah dibaca' })
  markRead(@Param('id') id: string, @Req() req: Request) {
    return this.notifications.markRead(id, req.authUser!);
  }

  @Post('read-all')
  @ApiOperation({ summary: 'Tandai seluruh notifikasi sudah dibaca' })
  markAllRead(@Req() req: Request) {
    return this.notifications.markAllRead(req.authUser!);
  }
}

@Module({ controllers: [NotificationController], providers: [NotificationService], exports: [NotificationService] })
export class NotificationModule {}
