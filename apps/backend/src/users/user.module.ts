import {
  Body,
  ConflictException,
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
  Req,
} from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Prisma, Role } from '@prisma/client';
import type { Request } from 'express';
import { PrismaService } from '../database/prisma.service.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { ApiErrors } from '../common/decorators/api-errors.decorator.js';
import { CreateUserDto, UpdateUserDto } from '../common/dto.js';
import { hashPassword, publicUser } from '../auth/auth.service.js';
import { NotificationModule, NotificationService } from '../notifications/notifications.module.js';
import { recordTicketChange } from '../common/read-state.js';

@Injectable()
export class UserService {
  constructor(
    private readonly db: PrismaService,
    private readonly notifications: NotificationService,
  ) {}
  /** List profiles without password hashes. */
  list() {
    return this.db.user.findMany({
      where: { deletedAt: null },
      select: publicUser,
      orderBy: { name: 'asc' },
    });
  }
  /** Fetch an admin-visible profile. */
  async get(id: string) {
    const user = await this.db.user.findFirst({
      where: { id, deletedAt: null },
      select: publicUser,
    });
    if (!user) throw new NotFoundException();
    return user;
  }
  /** Create a hashed account and its administrative audit record atomically. */
  async create(dto: CreateUserDto, actorId: string) {
    const passwordHash = await hashPassword(dto.password);
    try {
      return await this.db.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: { name: dto.name, email: dto.email, role: dto.role, passwordHash },
          select: publicUser,
        });
        await tx.auditLog.create({
          data: {
            actorId,
            action: 'CREATED',
            entity: 'USER',
            entityId: user.id,
            details: { name: user.name, role: user.role },
          },
        });
        return user;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')
        throw new ConflictException(
          'Email tersebut sudah digunakan. Silakan gunakan email lain yang belum terdaftar.',
        );
      throw error;
    }
  }
  /** Change access and invalidate sessions when credentials or permissions change. */
  async update(id: string, dto: UpdateUserDto, actorId: string) {
    const passwordHash = dto.password ? await hashPassword(dto.password) : undefined;
    try {
      return await this.db.$transaction(async (tx) => {
        // Serialize membership changes to protect the last active admin from concurrent edits.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(8172001)`;
        const before = await tx.user.findFirst({
          where: { id, deletedAt: null },
          select: publicUser,
        });
        if (!before) throw new NotFoundException();
        if (
          before.role === 'ADMIN' &&
          before.isActive &&
          (dto.is_active === false || (dto.role && dto.role !== 'ADMIN')) &&
          (await tx.user.count({ where: { role: 'ADMIN', isActive: true, deletedAt: null } })) <= 1
        )
          throw new ConflictException(
            'Admin aktif terakhir tidak dapat dinonaktifkan atau diubah perannya.',
          );
        const emailChanged = dto.email !== undefined && dto.email !== before.email;
        const revokeSessions =
          dto.is_active === false ||
          !!passwordHash ||
          emailChanged ||
          (dto.role !== undefined && dto.role !== before.role);
        const user = await tx.user.update({
          where: { id },
          data: {
            ...(dto.name !== undefined ? { name: dto.name } : {}),
            ...(dto.email !== undefined ? { email: dto.email } : {}),
            ...(emailChanged ? { emailVerified: false } : {}),
            ...(passwordHash ? { passwordHash } : {}),
            ...(dto.role !== undefined ? { role: dto.role } : {}),
            ...(dto.is_active !== undefined ? { isActive: dto.is_active } : {}),
            ...(revokeSessions ? { authVersion: { increment: 1 } } : {}),
          },
          select: publicUser,
        });
        if (revokeSessions)
          await tx.authSession.deleteMany({ where: { userId: id } });
        if (emailChanged)
          await tx.authAccount.deleteMany({ where: { userId: id } });
        await tx.auditLog.create({
          data: {
            actorId,
            action: 'UPDATED',
            entity: 'USER',
            entityId: id,
            details: { before, after: user, passwordChanged: !!passwordHash },
          },
        });
        return user;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')
        throw new ConflictException(
          'Email tersebut sudah digunakan. Silakan gunakan email lain yang belum terdaftar.',
        );
      throw error;
    }
  }

  /** Remove access while preserving the identity used by historical tickets/comments. */
  async delete(id: string, actorId: string) {
    if (id === actorId)
      throw new ForbiddenException('Akun yang sedang dipakai tidak dapat dihapus.');
    return this.db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(8172001)`;
      const before = await tx.user.findFirst({
        where: { id, deletedAt: null },
        select: publicUser,
      });
      if (!before) throw new NotFoundException();
      if (
        before.role === 'ADMIN' &&
        before.isActive &&
        (await tx.user.count({ where: { role: 'ADMIN', isActive: true, deletedAt: null } })) <= 1
      )
        throw new ConflictException('Admin aktif terakhir tidak dapat dihapus.');
      await tx.user.update({
        where: { id },
        data: { isActive: false, deletedAt: new Date(), email: `${id}@deleted.invalid`, authVersion: { increment: 1 } },
      });
      await tx.authSession.deleteMany({ where: { userId: id } });
      await tx.authAccount.deleteMany({ where: { userId: id } });
      await tx.teamGroupMember.deleteMany({ where: { userId: id } });
      const assigned = await tx.ticket.findMany({
        where: { assigneeId: id, status: { in: ['OPEN', 'IN_PROGRESS'] } },
        orderBy: { id: 'asc' },
      });
      for (const ticket of assigned) {
        const result = await tx.ticket.updateMany({
          where: { id: ticket.id, assigneeId: id, status: { in: ['OPEN', 'IN_PROGRESS'] } },
          data: { assigneeId: null, version: { increment: 1 }, updatedAt: new Date() },
        });
        if (!result.count) continue;
        const latest = await tx.ticket.findUniqueOrThrow({ where: { id: ticket.id } });
        await recordTicketChange(tx, ticket.id, actorId, latest.version);
        await tx.ticketActivity.create({
          data: {
            ticketId: ticket.id,
            actorId,
            action: 'UPDATED',
            fieldName: 'assignee_id',
            oldValue: id,
            newValue: null,
          },
        });
        if (ticket.requesterId !== actorId)
          await this.notifications.create(tx, {
            recipientId: ticket.requesterId,
            actorId,
            ticketId: ticket.id,
            kind: 'TICKET_UPDATED',
            title: `Petugas ${ticket.ticketNumber} berubah`,
            message: 'Petugas sebelumnya dihapus. Tiket menunggu penugasan kembali.',
          });
      }
      await tx.auditLog.create({
        data: {
          actorId,
          action: 'DELETED',
          entity: 'USER',
          entityId: id,
          details: { before, historyPreserved: true },
        },
      });
      return { ok: true };
    });
  }
}
@ApiTags('users')
@ApiErrors()
@ApiCookieAuth()
@Roles(Role.ADMIN)
@Controller('users')
export class UserController {
  constructor(private readonly users: UserService) {}
  @Get() @ApiOperation({ summary: 'Daftar akun' }) list() {
    return this.users.list();
  }
  @Get(':id') @ApiOperation({ summary: 'Detail akun' }) get(@Param('id') id: string) {
    return this.users.get(id);
  }
  @Post() @ApiOperation({ summary: 'Buat akun' }) create(
    @Body() dto: CreateUserDto,
    @Req() req: Request,
  ) {
    return this.users.create(dto, req.authUser!.id);
  }
  @Patch(':id') @ApiOperation({ summary: 'Ubah akun atau akses' }) update(
    @Param('id') id: string,
    @Body() dto: UpdateUserDto,
    @Req() req: Request,
  ) {
    return this.users.update(id, dto, req.authUser!.id);
  }
  @Delete(':id')
  @ApiOperation({ summary: 'Hapus akses akun tanpa menghapus riwayat tiket' })
  delete(@Param('id') id: string, @Req() req: Request) {
    return this.users.delete(id, req.authUser!.id);
  }
}
@ApiTags('team')
@ApiErrors()
@ApiCookieAuth()
@Roles(Role.ADMIN, Role.IT_SUPPORT)
@Controller('team')
export class TeamController {
  constructor(private readonly db: PrismaService) {}
  @Get()
  @ApiOperation({ summary: 'Petugas aktif dan jumlah assignment aktif' })
  async list() {
    const users = await this.db.user.findMany({
      where: { isActive: true, role: { in: ['ADMIN', 'IT_SUPPORT'] } },
      select: publicUser,
      orderBy: { name: 'asc' },
    });
    const counts = await this.db.ticket.groupBy({
      by: ['assigneeId'],
      where: { status: { in: ['OPEN', 'IN_PROGRESS'] }, assigneeId: { not: null } },
      _count: { _all: true },
    });
    return users.map((user) => ({
      ...user,
      activeTickets: counts.find((c) => c.assigneeId === user.id)?._count._all ?? 0,
    }));
  }
}
@Module({
  imports: [NotificationModule],
  controllers: [UserController, TeamController],
  providers: [UserService],
})
export class UserModule {}
