import {
  Body,
  Controller,
  Get,
  Injectable,
  Module,
  Param,
  Post,
  Req,
  Query,
  UnprocessableEntityException,
  NotFoundException,
  Res,
  UploadedFiles,
  UseInterceptors,
  UseGuards,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { ApiConsumes, ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { createHmac } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { Prisma, Role } from '@prisma/client';
import { ImageStorageService, publicImage, type UploadedImage } from './image-storage.service.js';
import {
  ImageUploadCapacity, ImageUploadErrors, ImageUploadModule, imageFilesInterceptor,
  processUpload, streamImage, type UploadRequest,
} from './image-upload.js';
import { PrismaService } from '../database/prisma.service.js';
import { ApiErrors } from '../common/decorators/api-errors.decorator.js';
import { TicketModule, TicketService } from '../tickets/ticket.module.js';
import { CreateCommentDto, CursorQueryDto } from '../common/dto.js';
import type { SessionUser } from '../common/types/session.types.js';
import { recordTicketChange } from '../common/read-state.js';

const authorSelect = { id: true, name: true, role: true } as const;
const commentInclude = {
  author: { select: authorSelect },
  attachments: {
    select: publicImage,
    orderBy: { position: 'asc' as const },
  },
  quotedComment: {
    select: {
      id: true,
      ticketId: true,
      body: true,
      createdAt: true,
      author: { select: authorSelect },
      _count: { select: { attachments: true } },
    },
  },
} as const;
type LoadedComment = Prisma.CommentGetPayload<{ include: typeof commentInclude }>;
const present = (comment: LoadedComment) => ({
  ...comment,
  quotedComment:
    comment.quotedComment?.ticketId === comment.ticketId
      ? {
          id: comment.quotedComment.id,
          body: comment.quotedComment.body,
          author: comment.quotedComment.author,
          createdAt: comment.quotedComment.createdAt,
          imageCount: comment.quotedComment._count.attachments,
        }
      : null,
});

@Injectable()
class CommentUploadAccess implements CanActivate {
  constructor(private readonly tickets: TicketService) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<Request>();
    await this.tickets.authorized(String(request.params.id), request.authUser!);
    return true;
  }
}

@Injectable()
export class CommentService {
  constructor(
    private readonly db: PrismaService,
    private readonly tickets: TicketService,
    private readonly config: ConfigService,
    private readonly images: ImageStorageService,
  ) {}
  /** List comments after checking ticket access. */
  async list(id: string, user: SessionUser, cursor?: string) {
    await this.tickets.authorized(id, user);
    if (cursor && !(await this.db.comment.findFirst({ where: { id: cursor, ticketId: id }, select: { id: true } })))
      throw new NotFoundException('Balasan tidak ditemukan. Muat ulang percakapan.');
    const comments = await this.db.comment.findMany({
      where: { ticketId: id },
      include: commentInclude,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 50,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    return comments.reverse().map(present);
  }
  /** Persist a public comment together with its activity event. */
  async create(id: string, dto: CreateCommentDto, user: SessionUser, files: UploadedImage[] = []) {
    const ticket = await this.tickets.authorized(id, user);
    if (!dto.body.trim() && !files.length)
      throw new UnprocessableEntityException(
        'Tulis balasan atau tambahkan minimal satu gambar sebelum mengirim.',
      );
    const existing = dto.client_request_id
      ? await this.db.comment.findUnique({
          where: {
            authorId_clientRequestId: { authorId: user.id, clientRequestId: dto.client_request_id },
          },
          include: commentInclude,
        })
      : null;
    if (existing) {
      if (existing.ticketId !== id)
        throw new UnprocessableEntityException(
          'Identitas pengiriman sudah digunakan. Muat ulang sebelum mengirim balasan baru.',
        );
      return present(existing);
    }
    const stored = await this.images.prepare(files);
    try {
      const mentionTokens = [...new Set(dto.mentions?.map((mention) => mention.toLowerCase()))].map((mention) => {
        const separator = mention.indexOf(':');
        return { kind: mention.slice(0, separator), targetId: mention.slice(separator + 1) };
      });
      return await this.db.$transaction(async (tx) => {
        if (
          dto.quoted_comment_id &&
          !(await tx.comment.findFirst({
            where: { id: dto.quoted_comment_id, ticketId: id },
            select: { id: true },
          }))
        )
          throw new UnprocessableEntityException(
            'Komentar yang dikutip sudah tidak tersedia di tiket ini. Batalkan kutipan lalu kirim kembali.',
          );
        const mentioned = new Set<string>();
        const groupIds = mentionTokens.filter(({ kind }) => kind === 'group').map(({ targetId }) => targetId);
        if (groupIds.length) {
          // Group updates lock these same rows before replacing members.
          await tx.$queryRaw`SELECT id FROM team_groups WHERE id IN (${Prisma.join(groupIds)}) ORDER BY id FOR SHARE`;
        }
        for (const { kind, targetId } of mentionTokens) {
          if (kind === 'user') {
            const target = await tx.user.findFirst({ where: { id: targetId, isActive: true } });
            if (!target)
              throw new UnprocessableEntityException('Pengguna yang disebut sudah tidak aktif.');
            if (!dto.body.includes(`@${target.name}`))
              throw new UnprocessableEntityException(
                'Teks mention pengguna tidak cocok dengan balasan.',
              );
            mentioned.add(target.id);
          } else {
            const group = await tx.teamGroup.findUnique({
              where: { id: targetId },
              include: {
                members: { where: { user: { isActive: true } }, select: { userId: true } },
              },
            });
            if (!group || !group.members.length)
              throw new UnprocessableEntityException('Grup yang disebut sudah tidak tersedia.');
            if (!dto.body.includes(`@${group.name}`))
              throw new UnprocessableEntityException(
                'Teks mention grup tidak cocok dengan balasan.',
              );
            for (const member of group.members) mentioned.add(member.userId);
          }
        }
        const recipientIds = [...mentioned].filter((recipientId) => recipientId !== user.id);
        const employeeIds = recipientIds.filter((recipientId) => recipientId !== ticket.requesterId);
        const newAccess = employeeIds.length
          ? (await tx.user.findMany({
              where: { id: { in: employeeIds }, isActive: true, role: Role.EMPLOYEE, ticketParticipations: { none: { ticketId: id } } },
              select: { id: true },
            })).map((recipient) => recipient.id).sort()
          : [];
        if (newAccess.length) {
          const confirmation = createHmac('sha256', this.config.getOrThrow<string>('SESSION_SECRET'))
            .update(JSON.stringify([id, user.id, dto.client_request_id ?? null, dto.body, newAccess]))
            .digest('hex');
          if (dto.mention_confirmation !== confirmation) {
            throw new UnprocessableEntityException({
              message: 'Konfirmasikan akses baru sebelum mengirim balasan.',
              details: { mention_confirmation: [confirmation] },
            });
          }
        }
        const comment = await tx.comment.create({
          data: {
            ticketId: id,
            authorId: user.id,
            authorRoleAtCreation: user.role as Role,
            body: dto.body,
            quotedCommentId: dto.quoted_comment_id,
            hasQuote: !!dto.quoted_comment_id,
            clientRequestId: dto.client_request_id,
            attachments: { create: stored },
          },
          include: commentInclude,
        });
        const updated = await tx.ticket.update({
          where: { id },
          data: { updatedAt: new Date(), version: { increment: 1 } },
        });
        await recordTicketChange(tx, id, user.id, updated.version);
        await tx.ticketActivity.create({
          data: { ticketId: id, actorId: user.id, action: 'COMMENTED' },
        });
        if (newAccess.length) {
          await tx.ticketParticipant.createMany({
            data: newAccess.map((userId) => ({ ticketId: id, userId })),
            skipDuplicates: true,
          });
          await tx.auditLog.create({
            data: { actorId: user.id, action: 'PARTICIPANTS_GRANTED', entity: 'TICKET', entityId: id, details: { userIds: newAccess, commentId: comment.id } },
          });
        }
        const recipients = new Map<string, boolean>();
        for (const recipientId of [ticket.requesterId, ticket.assigneeId].filter(
          Boolean,
        ) as string[])
          if (recipientId !== user.id) recipients.set(recipientId, false);
        for (const recipientId of recipientIds) recipients.set(recipientId, true);
        if (recipients.size) await tx.notification.createMany({
          data: [...recipients].map(([recipientId, wasMentioned]) => ({
              recipientId,
              actorId: user.id,
              ticketId: id,
              kind: wasMentioned ? 'MENTION' : 'COMMENT',
              title: wasMentioned
                ? `${user.name} menyebut Anda di ${ticket.ticketNumber}`
                : `Balasan baru di ${ticket.ticketNumber}`,
              message: ticket.subject,
          })),
        });
        return present(comment);
      });
    } catch (error) {
      await this.images.remove(stored.map((image) => image.storageKey));
      if (
        dto.client_request_id &&
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const previous = await this.db.comment.findUnique({
          where: {
            authorId_clientRequestId: { authorId: user.id, clientRequestId: dto.client_request_id },
          },
          include: commentInclude,
        });
        if (previous?.ticketId === id) return present(previous);
      }
      throw error;
    }
  }
  async attachment(
    ticketId: string,
    commentId: string,
    attachmentId: string,
    user: SessionUser,
    thumbnail: boolean,
  ) {
    await this.tickets.authorized(ticketId, user);
    const attachment = await this.db.commentAttachment.findFirst({
      where: { id: attachmentId, commentId, comment: { ticketId } },
    });
    if (!attachment) throw new NotFoundException('Gambar sudah tidak tersedia di percakapan ini.');
    return this.images.read(attachment.storageKey, thumbnail);
  }
}
@ApiTags('comments')
@ApiErrors()
@ApiCookieAuth()
@Controller('tickets/:id/comments')
export class CommentController {
  constructor(private readonly comments: CommentService) {}
  @Get()
  @ApiOperation({ summary: 'Percakapan tiket' })
  list(@Param('id') id: string, @Req() req: Request, @Query() query: CursorQueryDto) {
    return this.comments.list(id, req.authUser!, query.cursor);
  }
  @Get(':commentId/images/:attachmentId')
  async attachment(
    @Param('id') id: string,
    @Param('commentId') commentId: string,
    @Param('attachmentId') attachmentId: string,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.comments.attachment(
      id,
      commentId,
      attachmentId,
      req.authUser!,
      req.query.thumbnail === '1',
    );
    return streamImage(res, result);
  }
  @Post()
  @ApiConsumes('application/json', 'multipart/form-data')
  @UseGuards(CommentUploadAccess, ImageUploadCapacity)
  @UseInterceptors(ImageUploadErrors, imageFilesInterceptor(5))
  @ApiOperation({ summary: 'Kirim balasan publik' })
  async create(
    @Param('id') id: string,
    @Body() dto: CreateCommentDto,
    @Req() req: UploadRequest,
    @UploadedFiles() files?: UploadedImage[],
  ) {
    return processUpload(req, () => this.comments.create(id, dto, req.authUser!, files));
  }
}
@Module({
  imports: [TicketModule, ImageUploadModule],
  controllers: [CommentController],
  providers: [CommentService, CommentUploadAccess],
})
export class CommentModule {}
