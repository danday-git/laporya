import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { Body, Controller, Get, Injectable, Module, Put, Req, UnprocessableEntityException } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Prisma, Role, TicketPriority } from '@prisma/client';
import type { Request } from 'express';
import { PrismaService } from '../database/prisma.service.js';
import { ApiErrors } from '../common/decorators/api-errors.decorator.js';
import { Roles } from '../common/decorators/roles.decorator.js';

const defaults: Record<TicketPriority, { firstResponseHours: number; resolutionHours: number }> = {
  LOW: { firstResponseHours: 24, resolutionHours: 72 },
  MEDIUM: { firstResponseHours: 8, resolutionHours: 24 },
  HIGH: { firstResponseHours: 4, resolutionHours: 8 },
  URGENT: { firstResponseHours: 1, resolutionHours: 4 },
};

export class SlaTargetDto {
  @IsEnum(TicketPriority)
  priority!: TicketPriority;

  @IsInt()
  @Min(1)
  @Max(8760)
  firstResponseHours!: number;

  @IsInt()
  @Min(1)
  @Max(8760)
  resolutionHours!: number;
}

export class UpdateSlaSettingsDto {
  @IsBoolean()
  enabled!: boolean;

  @IsArray()
  @ArrayMinSize(4)
  @ArrayMaxSize(4)
  @ArrayUnique((target: SlaTargetDto) => target.priority)
  @ValidateNested({ each: true })
  @Type(() => SlaTargetDto)
  targets!: SlaTargetDto[];
}

@Injectable()
export class WorkspaceSettingsService {
  constructor(private readonly db: PrismaService) {}

  async getSla() {
    const workspace = await this.db.workspaceSetting.upsert({
      where: { id: 'default' },
      create: { id: 'default' },
      update: {},
    });
    const targets = await Promise.all(
      (Object.keys(defaults) as TicketPriority[]).map((priority) =>
        this.db.slaPolicy.upsert({
          where: { priority },
          create: { priority, ...defaults[priority] },
          update: {},
          select: { priority: true, firstResponseHours: true, resolutionHours: true },
        }),
      ),
    );
    return { enabled: workspace.slaEnabled, targets };
  }

  async updateSla(dto: UpdateSlaSettingsDto, actorId: string) {
    const priorities = new Set(dto.targets.map((target) => target.priority));
    if (priorities.size !== 4 || Object.keys(defaults).some((priority) => !priorities.has(priority as TicketPriority)))
      throw new UnprocessableEntityException('Isi target SLA untuk setiap prioritas satu kali.');

    const before = await this.getSla();
    const after = {
      enabled: dto.enabled,
      targets: [...dto.targets].sort((a, b) => a.priority.localeCompare(b.priority)),
    };
    await this.db.$transaction(async (tx) => {
      await tx.workspaceSetting.upsert({
        where: { id: 'default' },
        create: { id: 'default', slaEnabled: dto.enabled },
        update: { slaEnabled: dto.enabled },
      });
      for (const target of dto.targets) {
        await tx.slaPolicy.upsert({
          where: { priority: target.priority },
          create: target,
          update: {
            firstResponseHours: target.firstResponseHours,
            resolutionHours: target.resolutionHours,
          },
        });
      }
      await tx.auditLog.create({
        data: {
          actorId,
          action: 'UPDATED',
          entity: 'SLA_SETTINGS',
          entityId: 'default',
          details: { before, after } as unknown as Prisma.InputJsonValue,
        },
      });
    });
    return this.getSla();
  }
}

@ApiTags('settings')
@ApiErrors()
@ApiCookieAuth()
@Roles(Role.IT_SUPPORT, Role.ADMIN)
@Controller('settings')
export class WorkspaceSettingsController {
  constructor(private readonly settings: WorkspaceSettingsService) {}

  @Get('sla')
  @ApiOperation({ summary: 'Baca pengaturan SLA workspace' })
  getSla() {
    return this.settings.getSla();
  }

  @Put('sla')
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Ubah target SLA workspace' })
  updateSla(@Body() dto: UpdateSlaSettingsDto, @Req() req: Request) {
    return this.settings.updateSla(dto, req.authUser!.id);
  }
}

@Module({ controllers: [WorkspaceSettingsController], providers: [WorkspaceSettingsService], exports: [WorkspaceSettingsService] })
export class WorkspaceSettingsModule {}
