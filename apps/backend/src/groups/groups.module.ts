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
  UnprocessableEntityException,
} from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Prisma, Role } from '@prisma/client';
import { PrismaService } from '../database/prisma.service.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { CreateTeamGroupDto, UpdateTeamGroupDto } from '../common/dto.js';
import type { SessionUser } from '../common/types/session.types.js';

const groupInclude = {
  members: {
    include: {
      user: { select: { id: true, name: true, email: true, role: true, isActive: true } },
    },
    orderBy: { user: { name: 'asc' as const } },
  },
} as const;

@Injectable()
export class GroupService {
  constructor(private readonly db: PrismaService) {}

  async directory(includeEmail: boolean) {
    const [users, groups] = await Promise.all([
      this.db.user.findMany({
        where: { isActive: true },
        select: { id: true, name: true, email: includeEmail, role: true },
        orderBy: { name: 'asc' },
      }),
      this.db.teamGroup.findMany({
        where: { members: { some: { user: { isActive: true } } } },
        select: {
          id: true,
          name: true,
          _count: { select: { members: { where: { user: { isActive: true } } } } },
        },
        orderBy: { name: 'asc' },
      }),
    ]);
    return {
      users,
      groups: groups.map((group) => ({
        id: group.id,
        name: group.name,
        memberCount: group._count.members,
      })),
    };
  }

  async list() {
    return this.db.teamGroup.findMany({ include: groupInclude, orderBy: { name: 'asc' } });
  }

  private async validateMembers(tx: Prisma.TransactionClient, userIds: string[]) {
    const ids = [...new Set(userIds)];
    const count = await tx.user.count({ where: { id: { in: ids }, isActive: true } });
    if (count !== ids.length)
      throw new UnprocessableEntityException(
        'Ada anggota yang sudah tidak aktif atau tidak tersedia. Muat ulang daftar pengguna, lalu pilih anggota yang aktif.',
      );
    return ids;
  }

  async create(dto: CreateTeamGroupDto) {
    try {
      return await this.db.$transaction(async (tx) => {
        const userIds = await this.validateMembers(tx, dto.user_ids);
        return tx.teamGroup.create({
          data: {
            name: dto.name,
            members: { create: userIds.map((userId) => ({ userId })) },
          },
          include: groupInclude,
        });
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')
        throw new ConflictException(
          'Nama grup tersebut sudah digunakan. Gunakan nama divisi lain agar mudah dibedakan.',
        );
      throw error;
    }
  }

  async update(id: string, dto: UpdateTeamGroupDto) {
    try {
      return await this.db.$transaction(async (tx) => {
        // Lock the group before replacing memberships so concurrent edits cannot merge.
        const groups = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM team_groups WHERE id = ${id} FOR UPDATE`;
        if (!groups.length) throw new NotFoundException();
        if (dto.user_ids !== undefined) {
          const userIds = await this.validateMembers(tx, dto.user_ids);
          await tx.teamGroupMember.deleteMany({ where: { groupId: id } });
          if (userIds.length)
            await tx.teamGroupMember.createMany({
              data: userIds.map((userId) => ({ groupId: id, userId })),
            });
        }
        return tx.teamGroup.update({
          where: { id },
          data: dto.name !== undefined ? { name: dto.name } : {},
          include: groupInclude,
        });
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')
        throw new ConflictException(
          'Nama grup tersebut sudah digunakan. Gunakan nama divisi lain agar mudah dibedakan.',
        );
      throw error;
    }
  }

  async delete(id: string) {
    try {
      await this.db.teamGroup.delete({ where: { id } });
      return { ok: true };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025')
        throw new NotFoundException();
      throw error;
    }
  }
}

@ApiTags('groups')
@ApiCookieAuth()
@Controller()
export class GroupController {
  constructor(private readonly groups: GroupService) {}

  @Get('directory')
  @ApiOperation({ summary: 'Pengguna dan grup aktif untuk filter serta mention' })
  directory(@CurrentUser() user: SessionUser) {
    return this.groups.directory(user.role !== Role.EMPLOYEE);
  }

  @Get('groups')
  @Roles(Role.ADMIN)
  list() {
    return this.groups.list();
  }

  @Post('groups')
  @Roles(Role.ADMIN)
  create(@Body() dto: CreateTeamGroupDto) {
    return this.groups.create(dto);
  }

  @Patch('groups/:id')
  @Roles(Role.ADMIN)
  update(@Param('id') id: string, @Body() dto: UpdateTeamGroupDto) {
    return this.groups.update(id, dto);
  }

  @Delete('groups/:id')
  @Roles(Role.ADMIN)
  delete(@Param('id') id: string) {
    return this.groups.delete(id);
  }
}

@Module({ controllers: [GroupController], providers: [GroupService], exports: [GroupService] })
export class GroupsModule {}
