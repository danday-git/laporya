import {
  Body,
  ConflictException,
  Controller,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Req,
  ForbiddenException,
} from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Prisma, Role } from '@prisma/client';
import type { Request } from 'express';
import { PrismaService } from '../database/prisma.service.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { ApiErrors } from '../common/decorators/api-errors.decorator.js';
import { CreateCategoryDto, UpdateCategoryDto } from '../common/dto.js';

@Injectable()
export class CategoryService {
  constructor(private readonly db: PrismaService) {}
  /** Include inactive entries only in the administrative view. */
  list(all = false) {
    return this.db.category.findMany({
      where: all ? {} : { isActive: true },
      orderBy: { name: 'asc' },
    });
  }
  /** Create/update a category with a case-insensitive database uniqueness constraint. */
  async save(dto: CreateCategoryDto | UpdateCategoryDto, actorId: string, id?: string) {
    try {
      return await this.db.$transaction(async (tx) => {
        const before = id ? await tx.category.findUnique({ where: { id } }) : null;
        if (id && !before) throw new NotFoundException();
        const data = {
          ...(dto.name !== undefined ? { name: dto.name } : {}),
          ...('is_active' in dto && dto.is_active !== undefined ? { isActive: dto.is_active } : {}),
        };
        const category = id
          ? await tx.category.update({ where: { id }, data })
          : await tx.category.create({ data: { name: dto.name! } });
        await tx.auditLog.create({
          data: {
            actorId,
            action: id ? 'UPDATED' : 'CREATED',
            entity: 'CATEGORY',
            entityId: category.id,
            details: { before, after: category } as unknown as Prisma.InputJsonValue,
          },
        });
        return category;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')
        throw new ConflictException(
          'Nama kategori tersebut sudah digunakan. Pilih kategori yang ada atau gunakan nama lain.',
        );
      throw error;
    }
  }
}
@ApiTags('categories')
@ApiErrors()
@ApiCookieAuth()
@Controller('categories')
export class CategoryController {
  constructor(private readonly categories: CategoryService) {}
  @Get()
  @ApiOperation({ summary: 'Kategori aktif; admin dapat mengambil semua' })
  list(@Query('all') all: string, @Req() req: Request) {
    if (all === 'true' && req.authUser!.role !== 'ADMIN') throw new ForbiddenException();
    return this.categories.list(all === 'true');
  }
  @Post() @Roles(Role.ADMIN) @ApiOperation({ summary: 'Buat kategori' }) create(
    @Body() dto: CreateCategoryDto,
    @Req() req: Request,
  ) {
    return this.categories.save(dto, req.authUser!.id);
  }
  @Patch(':id') @Roles(Role.ADMIN) @ApiOperation({ summary: 'Ubah kategori' }) update(
    @Param('id') id: string,
    @Body() dto: UpdateCategoryDto,
    @Req() req: Request,
  ) {
    return this.categories.save(dto, req.authUser!.id, id);
  }
}
@Module({ controllers: [CategoryController], providers: [CategoryService] })
export class CategoryModule {}
