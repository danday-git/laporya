import {
  Body,
  ConflictException,
  Delete,
  Controller,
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
  Res,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ApiConsumes, ApiCookieAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Prisma, Role, TicketStatus } from '@prisma/client';
import type { Request, Response } from 'express';
import { createHash } from 'node:crypto';
import { PrismaService } from '../database/prisma.service.js';
import {
  CreateTicketDto, SavedFilterScopeDto, SaveTicketFilterDto, TicketQueryDto, UpdateTicketDto,
} from '../common/dto.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { ApiErrors } from '../common/decorators/api-errors.decorator.js';
import { isValidTransition } from '../common/workflow.js';
import type { SessionUser } from '../common/types/session.types.js';
import { authorizedTicket, ticketInclude } from '../common/ticket-access.js';
export { ticketInclude } from '../common/ticket-access.js';
import { ActivityModule } from '../activity/activity.module.js';
import { ActivityService } from '../activity/activity.service.js';
import { NotificationModule, NotificationService } from '../notifications/notifications.module.js';
import { recordTicketChange } from '../common/read-state.js';
import { ImageStorageService, publicImage, type UploadedImage } from '../comments/image-storage.service.js';
import {
  ImageUploadCapacity, ImageUploadErrors, ImageUploadModule, imageFilesInterceptor,
  processUpload, streamImage, type UploadRequest,
} from '../comments/image-upload.js';

const attachmentList = { select: publicImage, orderBy: { position: 'asc' as const } };
const ticketDetails = { ...ticketInclude, attachments: attachmentList };
const sortBy: Record<NonNullable<TicketQueryDto['sort']>, Prisma.TicketOrderByWithRelationInput[]> = {
  updated_desc: [{ updatedAt: 'desc' }],
  created_desc: [{ createdAt: 'desc' }],
  created_asc: [{ createdAt: 'asc' }],
  priority_desc: [{ priority: 'desc' }, { updatedAt: 'desc' }],
  assignee_asc: [{ assignee: { name: 'asc' } }, { updatedAt: 'desc' }],
};
const invalid = (field: string, message: string) =>
  new UnprocessableEntityException({
    message: 'Input tidak valid.',
    details: { [field]: [message] },
  });

@Injectable()
export class TicketService {
  constructor(
    private readonly db: PrismaService,
    private readonly activity: ActivityService,
    private readonly notifications: NotificationService,
    private readonly images: ImageStorageService,
  ) {}
  /** Check ownership without disclosing the existence of another employee's ticket. */
  async authorized(id: string, user: SessionUser) {
    const ticket = await authorizedTicket(this.db, id, user);
    const read = await this.db.ticketRead.findUnique({
      where: { ticketId_userId: { ticketId: id, userId: user.id } },
    });
    return { ...ticket, isUnread: !read || read.isUnread || read.version < ticket.version };
  }
  async details(id: string, user: SessionUser) {
    const ticket = await this.authorized(id, user);
    const attachments = await this.db.ticketAttachment.findMany({ where: { ticketId: id }, ...attachmentList });
    return { ...ticket, attachments };
  }
  async attachment(ticketId: string, attachmentId: string, user: SessionUser, thumbnail: boolean) {
    await authorizedTicket(this.db, ticketId, user);
    const attachment = await this.db.ticketAttachment.findFirst({
      where: { id: attachmentId, ticketId }, select: { storageKey: true },
    });
    if (!attachment) throw new NotFoundException('Gambar sudah tidak tersedia.');
    return this.images.read(attachment.storageKey, thumbnail);
  }
  /** Create the ticket and its first audit event atomically using a PostgreSQL sequence. */
  async create(dto: CreateTicketDto, user: SessionUser, files: UploadedImage[] = []) {
    const payload = [dto.subject, dto.description, dto.category_id, dto.priority ?? 'MEDIUM'];
    const fileFingerprints = files.map((file) => [
      file.originalname, file.mimetype, createHash('sha256').update(file.buffer).digest('hex'),
    ]);
    const fingerprint = createHash('sha256')
      .update(JSON.stringify(files.length ? [...payload, fileFingerprints] : payload))
      .digest('hex');
    const replay = async () => {
      if (!dto.client_request_id) return null;
      const previous = await this.db.ticket.findUnique({
        where: { requesterId_clientRequestId: { requesterId: user.id, clientRequestId: dto.client_request_id } },
        include: ticketDetails,
      });
      if (previous && previous.requestFingerprint !== fingerprint)
        throw new ConflictException('Identitas pengiriman sudah digunakan untuk isi tiket lain. Kirim sebagai tiket baru.');
      return previous;
    };
    const previous = await replay();
    if (previous) return previous;
    const stored = files.length ? await this.images.prepare(files) : [];
    try {
      return await this.db.$transaction(async (tx) => {
        const category = await tx.category.findFirst({
          where: { id: dto.category_id, isActive: true },
        });
        if (!category) throw invalid('category_id', 'Kategori tidak tersedia. Pilih kategori aktif.');
        const [sequence] = await tx.$queryRaw<
          { n: bigint }[]
        >`SELECT nextval('ticket_number_seq') AS n`;
        const ticket = await tx.ticket.create({
          data: {
            subject: dto.subject,
            description: dto.description,
            categoryId: category.id,
            priority: dto.priority ?? 'MEDIUM',
            requesterId: user.id,
            clientRequestId: dto.client_request_id,
            requestFingerprint: dto.client_request_id ? fingerprint : null,
            ticketNumber: `HD-${sequence.n}`,
            ...(stored.length ? { attachments: { create: stored } } : {}),
          },
          include: ticketDetails,
        });
        await tx.ticketActivity.create({
          data: {
            ticketId: ticket.id,
            actorId: user.id,
            action: 'CREATED',
            newValue: JSON.stringify({ subject: ticket.subject, status: ticket.status }),
          },
        });
        await recordTicketChange(tx, ticket.id, user.id, ticket.version);
        return ticket;
      });
    } catch (error) {
      if (stored.length) {
        const keys = stored.map((image) => image.storageKey);
        // A dropped database connection may hide a successful commit.
        const committed = await this.db.ticketAttachment.findMany({
          where: { storageKey: { in: keys } }, select: { storageKey: true },
        }).catch(() => null);
        if (committed) {
          const used = new Set(committed.map((image) => image.storageKey));
          await this.images.remove(keys.filter((key) => !used.has(key)));
        }
      }
      if (dto.client_request_id && error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const previous = await replay();
        if (previous) return previous;
      }
      throw error;
    }
  }
  /** Apply all filters and ownership before counting and paginating. */
  async list(query: TicketQueryDto, user: SessionUser) {
    const conditions: Prisma.TicketWhereInput[] = [];
    if (user.role === 'EMPLOYEE' || query.scope === 'mine')
      conditions.push({
        OR: [{ requesterId: user.id }, { participants: { some: { userId: user.id } } }],
      });
    if (query.scope === 'assigned') conditions.push({ assigneeId: user.id });
    else if (query.assignee_id) conditions.push({ assigneeId: query.assignee_id });
    if (query.requester_id && user.role !== 'EMPLOYEE')
      conditions.push({ requesterId: query.requester_id });
    if (query.status) conditions.push({ status: query.status });
    if (query.priority) conditions.push({ priority: query.priority });
    if (query.category_id) conditions.push({ categoryId: query.category_id });
    if (query.read_state === 'unread')
      conditions.push({
        OR: [
          { reads: { none: { userId: user.id } } },
          { reads: { some: { userId: user.id, isUnread: true } } },
        ],
      });
    if (query.read_state === 'read')
      conditions.push({ reads: { some: { userId: user.id, isUnread: false } } });
    if (query.search)
      conditions.push({
        OR: [
          { subject: { contains: query.search, mode: 'insensitive' } },
          { ticketNumber: { contains: query.search, mode: 'insensitive' } },
        ],
      });
    if (query.created_from) {
      const from = new Date(`${query.created_from.slice(0, 10)}T00:00:00+07:00`);
      conditions.push({ createdAt: { gte: from } });
    }
    if (query.created_to) {
      const until = new Date(`${query.created_to.slice(0, 10)}T00:00:00+07:00`);
      until.setUTCDate(until.getUTCDate() + 1);
      conditions.push({ createdAt: { lt: until } });
    }
    if (query.created_from && query.created_to && query.created_from > query.created_to)
      throw invalid('created_from', 'Tanggal awal harus sebelum atau sama dengan tanggal akhir.');
    const where: Prisma.TicketWhereInput = { AND: conditions };
    const [total, data] = await this.db.$transaction(
      [
        this.db.ticket.count({ where }),
        this.db.ticket.findMany({
          where,
          skip: (query.page - 1) * query.limit,
          take: query.limit,
          include: {
            ...ticketInclude,
            reads: { where: { userId: user.id }, select: { isUnread: true } },
          },
          orderBy: [...sortBy[query.sort ?? 'updated_desc'], { id: 'desc' }],
        }),
      ],
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
    return {
      data: data.map(({ reads, ...ticket }) => ({
        ...ticket,
        isUnread: !reads.length || reads[0].isUnread,
      })),
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.ceil(total / query.limit),
    };
  }
  savedFilters(scope: SavedFilterScopeDto['scope'], user: SessionUser) {
    this.checkFilterScope(scope, user);
    return this.db.savedTicketFilter.findMany({
      where: { userId: user.id, scope }, orderBy: { name: 'asc' },
      select: { id: true, name: true, params: true },
    });
  }

  async saveFilter(dto: SaveTicketFilterDto, user: SessionUser) {
    const { name, scope, ...filters } = dto;
    this.checkFilterScope(scope, user);
    if (filters.created_from && filters.created_to && filters.created_from > filters.created_to)
      throw invalid('created_from', 'Tanggal awal harus sebelum atau sama dengan tanggal akhir.');
    const params = Object.fromEntries(Object.entries(filters).filter(([, value]) => typeof value === 'string' && value));
    try {
      return await this.db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM users WHERE id = ${user.id} FOR NO KEY UPDATE`;
        const where = { userId: user.id, scope };
        if ((await tx.savedTicketFilter.count({ where })) >= 30)
          throw new UnprocessableEntityException('Maksimal 30 filter tersimpan. Hapus satu filter untuk menyimpan yang baru.');
        return tx.savedTicketFilter.create({
          data: { ...where, name, params },
          select: { id: true, name: true, params: true },
        });
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')
        throw new ConflictException('Nama filter sudah digunakan. Pilih nama lain.');
      throw error;
    }
  }

  async deleteFilter(id: string, user: SessionUser) {
    const result = await this.db.savedTicketFilter.deleteMany({
      where: { id, userId: user.id, ...(user.role === 'EMPLOYEE' ? { scope: 'mine' } : {}) },
    });
    if (!result.count) throw new NotFoundException('Filter tersimpan tidak ditemukan.');
    return { ok: true };
  }

  private checkFilterScope(scope: SavedFilterScopeDto['scope'], user: SessionUser) {
    if (scope === 'all' && user.role === 'EMPLOYEE') throw new ForbiddenException();
  }
  /** Save properties, timestamps and field events in one transaction with optimistic concurrency. */
  async update(id: string, dto: UpdateTicketDto, user: SessionUser) {
    if (user.role === 'EMPLOYEE') throw new ForbiddenException();
    return this.db.$transaction(async (tx) => {
      const before = await tx.ticket.findUnique({ where: { id } });
      if (!before) throw new NotFoundException();
      if (dto.version !== undefined && before.version !== dto.version)
        throw new ConflictException('Tiket sudah berubah. Muat ulang sebelum menyimpan.');
      if (dto.status && !isValidTransition(before.status, dto.status))
        throw invalid('status', 'Perubahan status tidak diizinkan.');
      if (
        dto.category_id &&
        !(await tx.category.findFirst({ where: { id: dto.category_id, isActive: true } }))
      )
        throw invalid('category_id', 'Kategori tidak aktif.');
      if (dto.assignee_id) {
        // Keep the assignee eligible until the assignment commits.
        const assignees = await tx.$queryRaw<{ id: string }[]>`
          SELECT id FROM users WHERE id = ${dto.assignee_id}
            AND is_active AND deleted_at IS NULL AND role IN ('ADMIN', 'IT_SUPPORT') FOR SHARE
        `;
        if (!assignees.length)
          throw invalid('assignee_id', 'Petugas harus anggota support/admin aktif.');
      }
      const data: Prisma.TicketUpdateManyMutationInput = {};
      const changes: { fieldName: string; oldValue: string | null; newValue: string | null }[] = [];
      for (const [field, column] of [
        ['status', 'status'],
        ['priority', 'priority'],
        ['category_id', 'categoryId'],
        ['assignee_id', 'assigneeId'],
      ] as const) {
        const value = dto[field];
        if (value !== undefined && value !== before[column]) {
          Object.assign(data, { [column]: value });
          changes.push({ fieldName: field, oldValue: before[column], newValue: value });
        }
      }
      if (!changes.length) return tx.ticket.findUnique({ where: { id }, include: ticketDetails });
      if (dto.status && dto.status !== before.status) {
        if (dto.status === TicketStatus.RESOLVED) data.resolvedAt = new Date();
        if (dto.status === TicketStatus.IN_PROGRESS || dto.status === TicketStatus.OPEN)
          data.resolvedAt = null;
        data.closedAt = dto.status === TicketStatus.CLOSED ? new Date() : null;
      }
      const result = await tx.ticket.updateMany({
        where: { id, version: before.version },
        data: { ...data, version: { increment: 1 }, updatedAt: new Date() },
      });
      if (!result.count)
        throw new ConflictException('Tiket sudah berubah. Muat ulang sebelum menyimpan.');
      if (data.resolvedAt instanceof Date)
        await tx.ticketResolution.createMany({
          data: { ticketId: id, resolvedAt: data.resolvedAt, priority: dto.priority ?? before.priority },
          skipDuplicates: true,
        });
      await this.activity.recordChange(tx, id, user.id, changes);
      await recordTicketChange(tx, id, user.id, before.version + 1);
      await this.notifications.create(tx, {
        recipientId: before.requesterId,
        actorId: user.id,
        ticketId: id,
        kind: 'TICKET_UPDATED',
        title: `Tiket ${before.ticketNumber} diperbarui`,
        message: `Diperbarui: ${changes
          .map(
            (change) =>
              ({
                status: 'status',
                priority: 'prioritas',
                category_id: 'kategori',
                assignee_id: 'petugas',
              })[change.fieldName] ?? 'informasi tiket',
          )
          .join(', ')}.`,
      });
      return tx.ticket.findUnique({ where: { id }, include: ticketDetails });
    });
  }
}
@ApiTags('tickets')
@ApiErrors()
@ApiCookieAuth()
@Controller('tickets')
export class TicketController {
  constructor(private readonly tickets: TicketService) {}
  @Get()
  @ApiOperation({ summary: 'Cari dan filter tiket sesuai akses' })
  list(@Query() query: TicketQueryDto, @Req() req: Request) {
    return this.tickets.list(query, req.authUser!);
  }
  @Post()
  @ApiConsumes('application/json', 'multipart/form-data')
  @UseGuards(ImageUploadCapacity)
  @UseInterceptors(ImageUploadErrors, imageFilesInterceptor(5))
  @ApiOperation({ summary: 'Buat tiket baru' })
  @ApiResponse({ status: 201, description: 'Tiket tersimpan.' })
  create(@Body() dto: CreateTicketDto, @Req() req: UploadRequest, @UploadedFiles() files?: UploadedImage[]) {
    return processUpload(req, () => this.tickets.create(dto, req.authUser!, files));
  }
  @Get('saved-filters')
  savedFilters(@Query() query: SavedFilterScopeDto, @Req() req: Request) {
    return this.tickets.savedFilters(query.scope, req.authUser!);
  }
  @Post('saved-filters')
  saveFilter(@Body() dto: SaveTicketFilterDto, @Req() req: Request) {
    return this.tickets.saveFilter(dto, req.authUser!);
  }
  @Delete('saved-filters/:filterId')
  deleteFilter(@Param('filterId') filterId: string, @Req() req: Request) {
    return this.tickets.deleteFilter(filterId, req.authUser!);
  }
  @Get(':id/images/:attachmentId')
  async attachment(
    @Param('id') id: string,
    @Param('attachmentId') attachmentId: string,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    return streamImage(res, await this.tickets.attachment(id, attachmentId, req.authUser!, req.query.thumbnail === '1'));
  }
  @Get(':id')
  @ApiOperation({ summary: 'Detail tiket' })
  get(@Param('id') id: string, @Req() req: Request) {
    return this.tickets.details(id, req.authUser!);
  }
  @Patch(':id')
  @Roles(Role.ADMIN, Role.IT_SUPPORT)
  @ApiOperation({ summary: 'Ubah penanganan tiket' })
  update(@Param('id') id: string, @Body() dto: UpdateTicketDto, @Req() req: Request) {
    return this.tickets.update(id, dto, req.authUser!);
  }
}
@Module({
  imports: [ActivityModule, NotificationModule, ImageUploadModule],
  controllers: [TicketController],
  providers: [TicketService],
  exports: [TicketService],
})
export class TicketModule {}
