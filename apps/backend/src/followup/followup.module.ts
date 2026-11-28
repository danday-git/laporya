import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { Prisma, Role } from '@prisma/client';
import type { Request } from 'express';
import { PrismaService } from '../database/prisma.service.js';
import { authorizedTicket, visibleTickets } from '../common/ticket-access.js';
import { recordTicketChange } from '../common/read-state.js';
import { ticketReference } from '../common/ticket-reference.js';
import {
  CreateReminderDto,
  LinkTicketDto,
  ReadTicketDto,
  UpdateReminderDto,
} from '../common/dto.js';
import type { SessionUser } from '../common/types/session.types.js';
import { NotificationModule, NotificationService } from '../notifications/notifications.module.js';
import { Roles } from '../common/decorators/roles.decorator.js';

const linkedSelect = {
  id: true,
  ticketNumber: true,
  subject: true,
  status: true,
  priority: true,
  requesterId: true,
} as const;

@Injectable()
export class FollowupService {
  constructor(
    private readonly db: PrismaService,
    private readonly notifications: NotificationService,
  ) {}

  async participants(ticketId: string, admin: SessionUser) {
    await authorizedTicket(this.db, ticketId, admin);
    const grants = await this.db.ticketParticipant.findMany({
      where: { ticketId },
      select: { user: { select: { id: true, name: true, role: true } } },
      orderBy: [{ user: { name: 'asc' } }, { userId: 'asc' }],
    });
    return grants.map(({ user }) => user);
  }

  async revokeParticipant(ticketId: string, userId: string, admin: SessionUser) {
    await authorizedTicket(this.db, ticketId, admin);
    return this.db.$transaction(async (tx) => {
      const revoked = await tx.ticketParticipant.deleteMany({ where: { ticketId, userId } });
      if (!revoked.count) throw new NotFoundException('Akses tambahan ini sudah tidak tersedia.');
      await tx.auditLog.create({
        data: { actorId: admin.id, action: 'PARTICIPANT_REVOKED', entity: 'TICKET', entityId: ticketId, details: { userId } },
      });
      return { ok: true };
    });
  }

  async read(id: string, dto: ReadTicketDto, user: SessionUser) {
    await authorizedTicket(this.db, id, user);
    return this.db.$transaction(async (tx) => {
      const [ticket] = await tx.$queryRaw<
        { version: number }[]
      >`SELECT version FROM tickets WHERE id = ${id} FOR UPDATE`;
      if (dto.version > ticket.version)
        throw new UnprocessableEntityException('Versi tiket tidak valid.');
      const before = await tx.ticketRead.findUnique({
        where: { ticketId_userId: { ticketId: id, userId: user.id } },
      });
      const version = Math.max(dto.version, before?.version ?? 0);
      const isUnread =
        dto.version >= ticket.version
          ? false
          : before && before.version >= ticket.version
            ? before.isUnread
            : true;
      const state = { version, isUnread, readAt: new Date() };
      return tx.ticketRead.upsert({
        where: { ticketId_userId: { ticketId: id, userId: user.id } },
        create: { ticketId: id, userId: user.id, ...state },
        update: state,
      });
    });
  }

  async unread(id: string, user: SessionUser) {
    await authorizedTicket(this.db, id, user);
    return this.db.$transaction(async (tx) => {
      const [ticket] = await tx.$queryRaw<
        { version: number }[]
      >`SELECT version FROM tickets WHERE id = ${id} FOR UPDATE`;
      return tx.ticketRead.upsert({
        where: { ticketId_userId: { ticketId: id, userId: user.id } },
        create: { ticketId: id, userId: user.id, version: ticket.version, isUnread: true },
        update: { isUnread: true },
      });
    });
  }

  private future(value: string) {
    const dueAt = new Date(value);
    if (dueAt.getTime() <= Date.now())
      throw new UnprocessableEntityException('Pilih waktu pengingat yang belum lewat.');
    return dueAt;
  }

  async reminders(user: SessionUser, completed: boolean, ticketId?: string) {
    const where = {
      userId: user.id,
      ticket: visibleTickets(user),
      ...(ticketId ? { ticketId } : {}),
      completedAt: completed ? { not: null } : null,
    };
    const [data, dueCount] = await Promise.all([
      this.db.ticketReminder.findMany({
        where,
        include: { ticket: { select: linkedSelect } },
        orderBy: [{ dueAt: completed ? 'desc' : 'asc' }, { id: 'asc' }],
      }),
      this.db.ticketReminder.count({
        where: { userId: user.id, ticket: visibleTickets(user), completedAt: null, dueAt: { lte: new Date() } },
      }),
    ]);
    return { data, dueCount };
  }

  async createReminder(dto: CreateReminderDto, user: SessionUser) {
    await authorizedTicket(this.db, dto.ticket_id, user);
    return this.db.ticketReminder.create({
      data: {
        userId: user.id,
        ticketId: dto.ticket_id,
        dueAt: this.future(dto.due_at),
        note: dto.note ?? '',
      },
    });
  }

  async updateReminder(id: string, dto: UpdateReminderDto, user: SessionUser) {
    const result = await this.db.ticketReminder.updateMany({
      where: { id, userId: user.id, ticket: visibleTickets(user) },
      data: {
        ...(dto.due_at ? { dueAt: this.future(dto.due_at), completedAt: null } : {}),
        ...(dto.completed !== undefined ? { completedAt: dto.completed ? new Date() : null } : {}),
        ...(dto.note !== undefined ? { note: dto.note } : {}),
      },
    });
    if (!result.count) throw new NotFoundException();
    return { ok: true };
  }

  async deleteReminder(id: string, user: SessionUser) {
    const result = await this.db.ticketReminder.deleteMany({ where: { id, userId: user.id, ticket: visibleTickets(user) } });
    if (!result.count) throw new NotFoundException();
    return { ok: true };
  }

  async links(id: string, user: SessionUser) {
    await authorizedTicket(this.db, id, user);
    const links = await this.db.ticketLink.findMany({
      where: { OR: [{ sourceId: id }, { targetId: id }] },
      include: {
        source: {
          select: {
            ...linkedSelect,
            participants: { where: { userId: user.id }, select: { userId: true } },
          },
        },
        target: {
          select: {
            ...linkedSelect,
            participants: { where: { userId: user.id }, select: { userId: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
    return links.flatMap((link) => {
      const { participants, ...ticket } = link.sourceId === id ? link.target : link.source;
      if (user.role === 'EMPLOYEE' && ticket.requesterId !== user.id && !participants.length)
        return [];
      return [
        {
          id: link.id,
          relation: link.relation,
          ticket,
          canRemove: user.role !== 'EMPLOYEE' || link.createdById === user.id,
        },
      ];
    });
  }

  private async touchLink(
    tx: Prisma.TransactionClient,
    id: string,
    user: SessionUser,
    removed = false,
  ) {
    const ticket = await tx.ticket.update({
      where: { id },
      data: { version: { increment: 1 }, updatedAt: new Date() },
    });
    await recordTicketChange(tx, id, user.id, ticket.version);
    await tx.ticketActivity.create({
      data: {
        ticketId: id,
        actorId: user.id,
        action: removed ? 'UNLINKED' : 'LINKED',
        fieldName: 'related_ticket',
      },
    });
    if (ticket.requesterId !== user.id)
      await this.notifications.create(tx, {
        ticketId: id,
        recipientId: ticket.requesterId,
        actorId: user.id,
        kind: 'TICKET_UPDATED',
        title: `${ticket.ticketNumber}: tiket terkait ${removed ? 'dihapus' : 'ditambahkan'}`,
        message: 'Buka bagian Tiket terkait untuk melihat daftar yang bisa Anda akses.',
      });
  }

  async link(id: string, dto: LinkTicketDto, user: SessionUser) {
    await authorizedTicket(this.db, id, user);
    const reference = ticketReference(dto.reference);
    if (!reference)
      throw new UnprocessableEntityException(
        'Masukkan nomor HD-, ID, atau tautan tiket yang valid.',
      );
    const target = await authorizedTicket(this.db, reference, user);
    if (target.id === id)
      throw new UnprocessableEntityException('Tiket tidak bisa ditautkan ke dirinya sendiri.');
    const [sourceId, targetId] = [id, target.id].sort();
    try {
      return await this.db.$transaction(async (tx) => {
        const before = await tx.ticketLink.findUnique({
          where: { sourceId_targetId: { sourceId, targetId } },
        });
        if (before) return before;
        const link = await tx.ticketLink.create({
          data: { sourceId, targetId, createdById: user.id, relation: dto.relation ?? 'RELATED' },
        });
        // Always take ticket row locks in the same order for reciprocal operations.
        for (const ticketId of [sourceId, targetId])
          await this.touchLink(tx, ticketId, user);
        return link;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')
        return this.db.ticketLink.findUnique({
          where: { sourceId_targetId: { sourceId, targetId } },
        });
      throw error;
    }
  }

  async unlink(id: string, linkId: string, user: SessionUser) {
    await authorizedTicket(this.db, id, user);
    const link = await this.db.ticketLink.findUnique({
      where: { id: linkId },
    });
    if (!link || (link.sourceId !== id && link.targetId !== id)) throw new NotFoundException();
    if (user.role === 'EMPLOYEE' && link.createdById !== user.id) throw new ForbiddenException();
    await authorizedTicket(this.db, link.sourceId, user);
    await authorizedTicket(this.db, link.targetId, user);
    return this.db.$transaction(async (tx) => {
      const result = await tx.ticketLink.deleteMany({ where: { id: linkId } });
      if (result.count) {
        await this.touchLink(tx, link.sourceId, user, true);
        await this.touchLink(tx, link.targetId, user, true);
      }
      return { ok: true };
    });
  }
}

@ApiTags('ticket-followup')
@ApiCookieAuth()
@Controller()
export class FollowupController {
  constructor(private readonly followup: FollowupService) {}
  @Get('tickets/:id/participants')
  @Roles(Role.ADMIN)
  participants(@Param('id') id: string, @Req() req: Request) {
    return this.followup.participants(id, req.authUser!);
  }
  @Delete('tickets/:id/participants/:userId')
  @Roles(Role.ADMIN)
  revokeParticipant(@Param('id') id: string, @Param('userId') userId: string, @Req() req: Request) {
    return this.followup.revokeParticipant(id, userId, req.authUser!);
  }
  @Post('tickets/:id/read') read(
    @Param('id') id: string,
    @Body() dto: ReadTicketDto,
    @Req() req: Request,
  ) {
    return this.followup.read(id, dto, req.authUser!);
  }
  @Post('tickets/:id/unread') unread(@Param('id') id: string, @Req() req: Request) {
    return this.followup.unread(id, req.authUser!);
  }
  @Get('reminders') reminders(
    @Req() req: Request,
    @Query('completed') completed?: string,
    @Query('ticket_id') ticketId?: string,
  ) {
    return this.followup.reminders(req.authUser!, completed === 'true', ticketId);
  }
  @Post('reminders') createReminder(@Body() dto: CreateReminderDto, @Req() req: Request) {
    return this.followup.createReminder(dto, req.authUser!);
  }
  @Patch('reminders/:id') updateReminder(
    @Param('id') id: string,
    @Body() dto: UpdateReminderDto,
    @Req() req: Request,
  ) {
    return this.followup.updateReminder(id, dto, req.authUser!);
  }
  @Delete('reminders/:id') deleteReminder(@Param('id') id: string, @Req() req: Request) {
    return this.followup.deleteReminder(id, req.authUser!);
  }
  @Get('tickets/:id/links') links(@Param('id') id: string, @Req() req: Request) {
    return this.followup.links(id, req.authUser!);
  }
  @Post('tickets/:id/links') link(
    @Param('id') id: string,
    @Body() dto: LinkTicketDto,
    @Req() req: Request,
  ) {
    return this.followup.link(id, dto, req.authUser!);
  }
  @Delete('tickets/:id/links/:linkId') unlink(
    @Param('id') id: string,
    @Param('linkId') linkId: string,
    @Req() req: Request,
  ) {
    return this.followup.unlink(id, linkId, req.authUser!);
  }
}

@Module({
  imports: [NotificationModule],
  controllers: [FollowupController],
  providers: [FollowupService],
})
export class FollowupModule {}
