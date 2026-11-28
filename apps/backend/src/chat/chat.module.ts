import {
  Body, ConflictException, Controller, Delete, ForbiddenException, Get, GoneException, Injectable,
  Module, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query, UnprocessableEntityException,
} from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { Prisma } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsBoolean, IsInt, IsISO8601, IsString, IsUUID,
  Length, Matches, Max, Min, ValidateIf,
} from 'class-validator';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import type { SessionUser } from '../common/types/session.types.js';
import { PrismaService } from '../database/prisma.service.js';

const profile = { id: true, name: true } as const;
const messageSelect = {
  id: true, body: true, sequence: true, createdAt: true, editedAt: true, deletedAt: true, author: { select: profile },
} as const;
const trim = Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value);
const ifProvided = ValidateIf((_object: unknown, value: unknown) => value !== undefined);
const maxSequence = 2_147_483_647;
const restorePeriod = 30 * 24 * 60 * 60 * 1000;
const unavailable = () => new NotFoundException('Percakapan tidak tersedia.');

class CreateChatDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(19) @ArrayUnique() @IsUUID('all', { each: true })
  recipient_ids!: string[];

  @ifProvided @trim @IsString() @Length(2, 80)
  title?: string;
}

class ChatBodyDto {
  @trim @IsString() @Length(1, 4000)
  body!: string;
}

class SendChatMessageDto extends ChatBodyDto {
  @IsUUID()
  client_id!: string;
}

class GroupTitleDto {
  @trim @IsString() @Length(2, 80)
  title!: string;
}

class AnnouncementDto {
  @trim @IsString() @Length(0, 1500)
  announcement!: string;
}

class PinMessageDto {
  @ValidateIf((_object: unknown, value: unknown) => value !== null) @IsUUID()
  message_id!: string | null;
}

class CalendarRangeDto {
  @IsISO8601({ strict: true }) @Matches(/T.*(?:Z|[+-]\d{2}:\d{2})$/)
  from!: string;

  @IsISO8601({ strict: true }) @Matches(/T.*(?:Z|[+-]\d{2}:\d{2})$/)
  to!: string;
}

class GroupEventDto {
  @trim @IsString() @Length(1, 100)
  title!: string;

  @trim @IsString() @Length(0, 1500)
  description!: string;

  @IsISO8601({ strict: true }) @Matches(/T.*(?:Z|[+-]\d{2}:\d{2})$/)
  starts_at!: string;

  @IsISO8601({ strict: true }) @Matches(/T.*(?:Z|[+-]\d{2}:\d{2})$/)
  ends_at!: string;

  @IsInt() @Min(0) @Max(10080)
  reminder_minutes!: number;

  @IsBoolean()
  notify_all!: boolean;

  @IsArray() @ArrayMaxSize(20) @ArrayUnique() @IsUUID('all', { each: true })
  recipient_ids!: string[];
}

class MemberDto {
  @IsUUID()
  user_id!: string;
}

class ArchiveDto {
  @IsBoolean()
  archived!: boolean;
}

class ReadChatDto {
  @IsInt() @Min(1) @Max(maxSequence)
  sequence!: number;
}

class ChatMessagesQuery {
  @ifProvided @Type(() => Number) @IsInt() @Min(1) @Max(maxSequence)
  before?: number;
}

@Injectable()
class ChatService {
  constructor(private readonly db: PrismaService) {}

  async list(userId: string) {
    const memberships = await this.db.chatMember.findMany({
      where: { userId, thread: { OR: [
        { deletedAt: null },
        { ownerId: userId, deletedAt: { gt: new Date(Date.now() - restorePeriod) } },
      ] } },
      select: {
        lastReadSequence: true, joinedAfterSequence: true, archivedAt: true, hiddenAt: true,
        thread: {
          select: {
            id: true, title: true, ownerId: true, deletedAt: true, updatedAt: true, messageCount: true,
            members: { select: { user: { select: { ...profile, isActive: true } } }, orderBy: [{ user: { name: 'asc' } }, { userId: 'asc' }] },
            messages: { select: messageSelect, orderBy: { sequence: 'desc' }, take: 1 },
          },
        },
      },
      orderBy: [{ thread: { updatedAt: 'desc' } }, { threadId: 'desc' }],
    });
    return memberships.filter(({ thread, hiddenAt }) => !hiddenAt || thread.title !== null).map(({ thread, lastReadSequence, joinedAfterSequence, archivedAt }) => ({
      id: thread.id,
      title: thread.title,
      ownerId: thread.ownerId,
      archivedAt,
      joinedAfterSequence,
      deletedAt: thread.deletedAt,
      restoreUntil: thread.deletedAt ? new Date(thread.deletedAt.getTime() + restorePeriod) : null,
      members: thread.deletedAt ? [] : thread.members.map(({ user }) => user),
      latestMessage: !thread.deletedAt && thread.messages[0]?.sequence > joinedAfterSequence ? thread.messages[0] : null,
      updatedAt: thread.updatedAt,
      unread: !archivedAt && !thread.deletedAt && thread.messageCount > Math.max(lastReadSequence, joinedAfterSequence),
    }));
  }

  async unread(userId: string) {
    const [row] = await this.db.$queryRaw<{ count: number }[]>`
      SELECT count(*)::int AS count FROM chat_members m JOIN chat_threads t ON t.id = m.thread_id
      WHERE m.user_id = ${userId} AND m.archived_at IS NULL AND m.hidden_at IS NULL AND t.deleted_at IS NULL
        AND GREATEST(m.last_read_sequence, m.joined_after_sequence) < t.message_count
    `;
    return { count: row.count };
  }

  async create(userId: string, data: CreateChatDto) {
    const recipients = data.recipient_ids;
    if (recipients.includes(userId) || (data.title ? recipients.length < 2 : recipients.length !== 1)) {
      throw new UnprocessableEntityException('Pilih penerima lain yang sesuai untuk percakapan ini.');
    }
    const ids = [userId, ...recipients].sort();
    const count = await this.db.user.count({ where: { id: { in: ids }, isActive: true, deletedAt: null } });
    if (count !== ids.length) throw new UnprocessableEntityException('Penerima sudah tidak aktif atau tidak tersedia.');

    const directKey = data.title ? null : ids.join(':');
    try {
      return await this.db.chatThread.create({
        data: { title: data.title, directKey, ownerId: data.title ? userId : null, members: { create: ids.map((id) => ({ userId: id })) } },
        select: { id: true },
      });
    } catch (error) {
      if (directKey && error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const existing = await this.db.chatThread.findUnique({ where: { directKey }, select: { id: true } });
        if (existing) {
          await this.db.chatMember.updateMany({
            where: { threadId: existing.id, userId },
            data: { archivedAt: null, hiddenAt: null },
          });
          return existing;
        }
      }
      throw error;
    }
  }

  private withMember<T>(
    threadId: string, userId: string,
    action: (tx: Prisma.TransactionClient, member: {
      joinedAfterSequence: number;
      thread: { ownerId: string | null; messageCount: number; deletedAt: Date | null };
    }) => Promise<T>,
    restoring = false,
  ) {
    return this.db.$transaction(async (tx) => {
      // All writes lock the thread before checking current membership or assigning a sequence.
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT t.id FROM chat_threads t
        WHERE t.id = ${threadId} AND EXISTS (
          SELECT 1 FROM chat_members m WHERE m.thread_id = t.id AND m.user_id = ${userId}
        )
        FOR UPDATE
      `;
      if (!locked.length) throw unavailable();
      const member = await tx.chatMember.findUnique({
        where: { threadId_userId: { threadId, userId } },
        select: { joinedAfterSequence: true, thread: { select: { ownerId: true, messageCount: true, deletedAt: true } } },
      });
      if (!member || (member.thread.deletedAt && (!restoring || member.thread.ownerId !== userId))) throw unavailable();
      return action(tx, member);
    });
  }

  private requireOwner(ownerId: string | null, userId: string) {
    if (!ownerId) throw unavailable();
    if (ownerId !== userId) throw new ForbiddenException('Hanya pemilik yang dapat mengelola grup ini.');
  }

  async messages(threadId: string, userId: string, before?: number) {
    const member = await this.db.chatMember.findFirst({
      where: { threadId, userId, thread: { deletedAt: null } },
      select: { joinedAfterSequence: true },
    });
    if (!member) throw unavailable();
    const pageSize = 50;
    const rows = await this.db.chatMessage.findMany({
      where: {
        threadId,
        sequence: { gt: member.joinedAfterSequence, lt: before },
        thread: { deletedAt: null, members: { some: { userId, joinedAfterSequence: member.joinedAfterSequence } } },
      },
      select: messageSelect,
      orderBy: { sequence: 'desc' },
      take: pageSize + 1,
    });
    const data = rows.slice(0, pageSize).reverse();
    return { data, nextBefore: rows.length > pageSize ? data[0].sequence : null };
  }

  async send(threadId: string, userId: string, dto: SendChatMessageDto) {
    return this.withMember(threadId, userId, async (tx, member) => {
      const prior = await tx.chatMessage.findUnique({
        where: { threadId_authorId_clientId: { threadId, authorId: userId, clientId: dto.client_id } },
        select: messageSelect,
      });
      if (prior) {
        if (prior.sequence <= member.joinedAfterSequence || (!prior.editedAt && !prior.deletedAt && prior.body !== dto.body))
          throw new ConflictException('Isi pesan berubah atau pesan lama tidak tersedia. Kirim sebagai pesan baru.');
        return prior;
      }
      const { messageCount: sequence } = await tx.chatThread.update({
        where: { id: threadId }, data: { messageCount: { increment: 1 } }, select: { messageCount: true },
      });
      const message = await tx.chatMessage.create({
        data: { threadId, authorId: userId, sequence, body: dto.body, clientId: dto.client_id },
        select: messageSelect,
      });
      await tx.chatMember.update({
        where: { threadId_userId: { threadId, userId } }, data: { lastReadSequence: sequence },
      });
      await tx.chatMember.updateMany({
        where: { threadId, userId: { not: userId }, hiddenAt: { not: null } },
        data: { hiddenAt: null },
      });
      return message;
    });
  }

  async read(threadId: string, userId: string, sequence: number) {
    return this.withMember(threadId, userId, async (tx, { thread }) => {
      const to = Math.min(sequence, thread.messageCount);
      await tx.chatMember.updateMany({
        where: { threadId, userId, lastReadSequence: { lt: to } }, data: { lastReadSequence: to },
      });
      return { ok: true };
    });
  }

  rename(threadId: string, userId: string, title: string) {
    return this.withMember(threadId, userId, async (tx, { thread }) => {
      this.requireOwner(thread.ownerId, userId);
      await tx.chatThread.update({ where: { id: threadId }, data: { title } });
      return { ok: true };
    });
  }

  async groupInfo(threadId: string, userId: string) {
    const member = await this.db.chatMember.findFirst({
      where: { threadId, userId, thread: { ownerId: { not: null }, deletedAt: null } },
      select: {
        joinedAfterSequence: true,
        thread: { select: { announcement: true, pinnedMessage: { select: messageSelect } } },
      },
    });
    if (!member) throw unavailable();
    const { announcement, pinnedMessage } = member.thread;
    return { announcement, pinnedMessage: pinnedMessage && !pinnedMessage.deletedAt &&
      pinnedMessage.sequence > member.joinedAfterSequence ? pinnedMessage : null };
  }

  updateAnnouncement(threadId: string, userId: string, announcement: string) {
    return this.withMember(threadId, userId, async (tx, { thread }) => {
      this.requireOwner(thread.ownerId, userId);
      await tx.chatThread.update({ where: { id: threadId }, data: { announcement } });
      return { ok: true };
    });
  }

  pinMessage(threadId: string, userId: string, messageId: string | null) {
    return this.withMember(threadId, userId, async (tx, { thread, joinedAfterSequence }) => {
      this.requireOwner(thread.ownerId, userId);
      if (messageId && !(await tx.chatMessage.findFirst({
        where: { id: messageId, threadId, deletedAt: null, sequence: { gt: joinedAfterSequence } }, select: { id: true },
      }))) throw new NotFoundException('Pesan tidak tersedia.');
      await tx.chatThread.update({ where: { id: threadId }, data: { pinnedMessageId: messageId } });
      return { ok: true };
    });
  }

  async listEvents(threadId: string, userId: string, range: CalendarRangeDto) {
    const from = new Date(range.from);
    const to = new Date(range.to);
    const duration = to.getTime() - from.getTime();
    if (!(duration > 0 && duration <= 32 * 86400000))
      throw new UnprocessableEntityException('Pilih rentang kalender paling lama 32 hari.');
    const group = { ownerId: { not: null }, deletedAt: null, members: { some: { userId } } };
    if (!(await this.db.chatThread.findFirst({ where: { id: threadId, ...group }, select: { id: true } }))) throw unavailable();
    return this.db.chatEvent.findMany({
      where: { threadId, thread: group, startsAt: { lt: to }, endsAt: { gt: from } },
      orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
    });
  }

  saveEvent(threadId: string, userId: string, dto: GroupEventDto, eventId?: string) {
    return this.withMember(threadId, userId, async (tx, { thread }) => {
      if (!thread.ownerId) throw unavailable();
      const existing = eventId ? await this.eventForChange(tx, threadId, eventId, userId, thread.ownerId) : null;
      const startsAt = new Date(dto.starts_at);
      const endsAt = new Date(dto.ends_at);
      if (!(startsAt.getTime() > Date.now() && endsAt > startsAt))
        throw new UnprocessableEntityException('Waktu mulai harus di masa depan dan waktu selesai harus setelah waktu mulai.');
      const ids = dto.recipient_ids.sort();
      if (dto.notify_all ? ids.length > 0 : ids.length === 0)
        throw new UnprocessableEntityException('Pilih semua anggota atau pilih anggota yang akan menerima pengingat.');
      if (ids.length && await tx.chatMember.count({
        where: { threadId, userId: { in: ids }, user: { isActive: true, deletedAt: null } },
      }) !== ids.length) throw new UnprocessableEntityException('Penerima pengingat harus anggota grup yang aktif.');
      const values = {
        title: dto.title, description: dto.description, startsAt, endsAt,
        reminderMinutes: dto.reminder_minutes, reminderAt: new Date(startsAt.getTime() - dto.reminder_minutes * 60_000),
        notifyAll: dto.notify_all, recipientIds: ids,
      };
      if (!existing) return tx.chatEvent.create({ data: { ...values, threadId, creatorId: userId } });
      if (existing.startsAt.getTime() !== startsAt.getTime() || existing.reminderMinutes !== values.reminderMinutes)
        await tx.notification.deleteMany({ where: { chatEventId: existing.id } });
      else if (!values.notifyAll)
        await tx.notification.deleteMany({ where: { chatEventId: existing.id, recipientId: { notIn: ids } } });
      return tx.chatEvent.update({ where: { id: existing.id }, data: values });
    });
  }

  cancelEvent(threadId: string, userId: string, eventId: string) {
    return this.withMember(threadId, userId, async (tx, { thread }) => {
      if (!thread.ownerId) throw unavailable();
      const event = await this.eventForChange(tx, threadId, eventId, userId, thread.ownerId);
      await tx.chatEvent.delete({ where: { id: event.id } });
      return { ok: true };
    });
  }

  private async eventForChange(tx: Prisma.TransactionClient, threadId: string, id: string, userId: string, ownerId: string) {
    await tx.$queryRaw`SELECT id FROM chat_events WHERE id = ${id} AND thread_id = ${threadId} FOR UPDATE`;
    const event = await tx.chatEvent.findFirst({ where: { id, threadId } });
    if (!event) throw new NotFoundException('Acara tidak ditemukan.');
    if (event.creatorId !== userId && ownerId !== userId)
      throw new ForbiddenException('Hanya pembuat acara atau pemilik grup yang dapat mengubah acara.');
    return event;
  }

  addMember(threadId: string, userId: string, target: string) {
    return this.withMember(threadId, userId, async (tx, { thread }) => {
      this.requireOwner(thread.ownerId, userId);
      const existing = await tx.chatMember.findUnique({ where: { threadId_userId: { threadId, userId: target } } });
      if (existing) throw new ConflictException('Orang ini sudah menjadi anggota grup.');
      const active = await tx.user.findFirst({ where: { id: target, isActive: true, deletedAt: null }, select: { id: true } });
      if (!active) throw new UnprocessableEntityException('Akun sudah tidak aktif atau tidak tersedia.');
      if (await tx.chatMember.count({ where: { threadId } }) >= 20)
        throw new UnprocessableEntityException('Satu grup dapat memiliki paling banyak 20 anggota.');
      await tx.chatMember.create({ data: {
        threadId, userId: target, joinedAfterSequence: thread.messageCount, lastReadSequence: thread.messageCount,
      } });
      return { ok: true };
    });
  }

  removeMember(threadId: string, userId: string, target: string, leaving: boolean) {
    return this.withMember(threadId, userId, async (tx, { thread }) => {
      if (!thread.ownerId) throw unavailable();
      if (!leaving) this.requireOwner(thread.ownerId, userId);
      if (target === thread.ownerId) throw new ConflictException('Pindahkan kepemilikan grup terlebih dahulu.');
      const removed = await tx.chatMember.deleteMany({ where: { threadId, userId: target } });
      if (!removed.count) throw new NotFoundException('Anggota grup tidak ditemukan.');
      await tx.$executeRaw`
        UPDATE chat_events SET recipient_ids = array_remove(recipient_ids, ${target})
        WHERE thread_id = ${threadId} AND ${target} = ANY(recipient_ids)
      `;
      await tx.notification.deleteMany({ where: { recipientId: target, chatEvent: { threadId } } });
      return { ok: true };
    });
  }

  transfer(threadId: string, userId: string, target: string) {
    return this.withMember(threadId, userId, async (tx, { thread }) => {
      this.requireOwner(thread.ownerId, userId);
      const activeMember = await tx.chatMember.findFirst({
        where: { threadId, userId: target, user: { isActive: true, deletedAt: null } }, select: { userId: true },
      });
      if (!activeMember || target === userId) throw new UnprocessableEntityException('Pilih anggota aktif lain untuk menjadi pemilik.');
      await tx.chatThread.update({ where: { id: threadId }, data: { ownerId: target } });
      return { ok: true };
    });
  }

  archive(threadId: string, userId: string, archived: boolean) {
    return this.withMember(threadId, userId, async (tx) => {
      await tx.chatMember.update({
        where: { threadId_userId: { threadId, userId } }, data: { archivedAt: archived ? new Date() : null },
      });
      return { ok: true };
    });
  }

  hideDirect(threadId: string, userId: string) {
    return this.withMember(threadId, userId, async (tx, { thread }) => {
      if (thread.ownerId !== null) throw new UnprocessableEntityException('Gunakan Hapus grup untuk menghapus grup chat.');
      await tx.chatMember.update({
        where: { threadId_userId: { threadId, userId } }, data: { hiddenAt: new Date() },
      });
      return { ok: true };
    });
  }

  deleteGroup(threadId: string, userId: string) {
    return this.withMember(threadId, userId, async (tx, { thread }) => {
      this.requireOwner(thread.ownerId, userId);
      await tx.chatThread.update({ where: { id: threadId }, data: { deletedAt: new Date() } });
      return { ok: true };
    });
  }

  restore(threadId: string, userId: string) {
    return this.withMember(threadId, userId, async (tx, { thread }) => {
      this.requireOwner(thread.ownerId, userId);
      if (thread.deletedAt) {
        if (Date.now() - thread.deletedAt.getTime() >= restorePeriod)
          throw new GoneException('Batas 30 hari untuk memulihkan grup ini sudah lewat.');
        await tx.chatThread.update({ where: { id: threadId }, data: { deletedAt: null } });
        await tx.chatMember.update({ where: { threadId_userId: { threadId, userId } }, data: { archivedAt: null } });
      }
      return { ok: true };
    }, true);
  }

  changeMessage(threadId: string, userId: string, messageId: string, body: string | null) {
    return this.withMember(threadId, userId, async (tx, { joinedAfterSequence }) => {
      const message = await tx.chatMessage.findFirst({
        where: { id: messageId, threadId, sequence: { gt: joinedAfterSequence } },
        select: messageSelect,
      });
      if (!message) throw new NotFoundException('Pesan tidak tersedia.');
      if (message.author.id !== userId) throw new ForbiddenException('Hanya penulis yang dapat mengubah atau menghapus pesan ini.');
      if (message.deletedAt && body !== null) throw new ConflictException('Pesan ini sudah dihapus.');
      if (message.deletedAt || message.body === body) return message;
      if (body === null) await tx.chatThread.updateMany({
        where: { id: threadId, pinnedMessageId: messageId }, data: { pinnedMessageId: null },
      });
      return tx.chatMessage.update({
        where: { id: messageId },
        data: body === null ? { body: '', deletedAt: new Date() } : { body, editedAt: new Date() },
        select: messageSelect,
      });
    });
  }
}

@ApiTags('chat')
@ApiCookieAuth()
@Controller('chat')
class ChatController {
  constructor(private readonly chat: ChatService) {}

  @Get()
  list(@CurrentUser() user: SessionUser) { return this.chat.list(user.id); }

  @Get('unread')
  unread(@CurrentUser() user: SessionUser) { return this.chat.unread(user.id); }

  @Post()
  create(@CurrentUser() user: SessionUser, @Body() dto: CreateChatDto) { return this.chat.create(user.id, dto); }

  @Get(':id/messages')
  messages(@CurrentUser() user: SessionUser, @Param('id', ParseUUIDPipe) id: string, @Query() dto: ChatMessagesQuery) {
    return this.chat.messages(id, user.id, dto.before);
  }

  @Post(':id/messages')
  send(@CurrentUser() user: SessionUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SendChatMessageDto) {
    return this.chat.send(id, user.id, dto);
  }

  @Patch(':id/read')
  read(@CurrentUser() user: SessionUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReadChatDto) {
    return this.chat.read(id, user.id, dto.sequence);
  }

  @Patch(':id/group')
  rename(@CurrentUser() user: SessionUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: GroupTitleDto) {
    return this.chat.rename(id, user.id, dto.title);
  }

  @Get(':id/group-info')
  groupInfo(@CurrentUser() user: SessionUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.chat.groupInfo(id, user.id);
  }

  @Patch(':id/announcement')
  announcement(@CurrentUser() user: SessionUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AnnouncementDto) {
    return this.chat.updateAnnouncement(id, user.id, dto.announcement);
  }

  @Patch(':id/pin')
  pin(@CurrentUser() user: SessionUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: PinMessageDto) {
    return this.chat.pinMessage(id, user.id, dto.message_id);
  }

  @Get(':id/events')
  events(@CurrentUser() user: SessionUser, @Param('id', ParseUUIDPipe) id: string, @Query() range: CalendarRangeDto) {
    return this.chat.listEvents(id, user.id, range);
  }

  @Post(':id/events')
  createEvent(@CurrentUser() user: SessionUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: GroupEventDto) {
    return this.chat.saveEvent(id, user.id, dto);
  }

  @Patch(':id/events/:eventId')
  updateEvent(@CurrentUser() user: SessionUser, @Param('id', ParseUUIDPipe) id: string,
    @Param('eventId', ParseUUIDPipe) eventId: string, @Body() dto: GroupEventDto) {
    return this.chat.saveEvent(id, user.id, dto, eventId);
  }

  @Delete(':id/events/:eventId')
  cancelEvent(@CurrentUser() user: SessionUser, @Param('id', ParseUUIDPipe) id: string,
    @Param('eventId', ParseUUIDPipe) eventId: string) {
    return this.chat.cancelEvent(id, user.id, eventId);
  }

  @Post(':id/members')
  addMember(@CurrentUser() user: SessionUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: MemberDto) {
    return this.chat.addMember(id, user.id, dto.user_id);
  }

  @Delete(':id/members/:memberId')
  removeMember(@CurrentUser() user: SessionUser, @Param('id', ParseUUIDPipe) id: string, @Param('memberId', ParseUUIDPipe) memberId: string) {
    return this.chat.removeMember(id, user.id, memberId, false);
  }

  @Patch(':id/owner')
  transfer(@CurrentUser() user: SessionUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: MemberDto) {
    return this.chat.transfer(id, user.id, dto.user_id);
  }

  @Post(':id/leave')
  leave(@CurrentUser() user: SessionUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.chat.removeMember(id, user.id, user.id, true);
  }

  @Patch(':id/archive')
  archive(@CurrentUser() user: SessionUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ArchiveDto) {
    return this.chat.archive(id, user.id, dto.archived);
  }

  @Delete(':id/direct')
  hideDirect(@CurrentUser() user: SessionUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.chat.hideDirect(id, user.id);
  }

  @Delete(':id')
  deleteGroup(@CurrentUser() user: SessionUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.chat.deleteGroup(id, user.id);
  }

  @Post(':id/restore')
  restore(@CurrentUser() user: SessionUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.chat.restore(id, user.id);
  }

  @Patch(':id/messages/:messageId')
  edit(@CurrentUser() user: SessionUser, @Param('id', ParseUUIDPipe) id: string,
    @Param('messageId', ParseUUIDPipe) messageId: string, @Body() dto: ChatBodyDto) {
    return this.chat.changeMessage(id, user.id, messageId, dto.body);
  }

  @Delete(':id/messages/:messageId')
  deleteMessage(@CurrentUser() user: SessionUser, @Param('id', ParseUUIDPipe) id: string, @Param('messageId', ParseUUIDPipe) messageId: string) {
    return this.chat.changeMessage(id, user.id, messageId, null);
  }
}

@Module({ controllers: [ChatController], providers: [ChatService] })
export class ChatModule {}
