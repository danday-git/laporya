import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsArray,
  ArrayMinSize,
  ArrayMaxSize,
  IsDateString,
  IsEmail,
  IsEnum,
  IsInt,
  IsIn,
  IsOptional,
  ValidateIf,
  IsString,
  IsUUID,
  IsUrl,
  Matches,
  Length,
  Max,
  Min,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional, OmitType } from '@nestjs/swagger';
import { Role, TaskPriority, TaskStatus, TicketPriority, TicketStatus } from '@prisma/client';
const trim = Transform(({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value,
);
const email = Transform(({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value,
);
// Optional fields may be omitted; null still has to satisfy the field validator.
const optional = ValidateIf((_object: unknown, value: unknown) => value !== undefined);

export class LoginDto {
  @ApiProperty() @email @IsEmail({}, { message: 'Email tidak valid.' }) email!: string;
  @ApiProperty()
  @IsString()
  @Length(1, 128, { message: 'Kata sandi wajib diisi.' })
  password!: string;
}
export class DemoLoginDto {
  @ApiProperty({ enum: ['EMPLOYEE', 'IT_SUPPORT', 'ADMIN'] })
  @IsString()
  @Length(1, 20, { message: 'Peran demo wajib diisi.' })
  role!: string;
}
export class ForgotPasswordDto {
  @ApiProperty() @email @IsEmail({}, { message: 'Email tidak valid.' }) email!: string;
}
export class ResetPasswordDto {
  @ApiProperty() @IsString() @Matches(/^[a-zA-Z0-9_-]{43}$/) token!: string;
  @ApiProperty() @IsString()
  @Length(8, 128, { message: 'Kata sandi harus 8–128 karakter.' })
  password!: string;
}
export class CursorQueryDto {
  @ApiPropertyOptional()
  @optional
  @IsUUID()
  cursor?: string;
}
export class CreateTicketDto {
  @ApiPropertyOptional()
  @optional
  @IsUUID('all', { message: 'Identitas pengiriman tiket tidak valid.' })
  client_request_id?: string;
  @ApiProperty()
  @trim
  @IsString()
  @Length(5, 120, { message: 'Judul harus 5–120 karakter.' })
  subject!: string;
  @ApiProperty()
  @trim
  @IsString()
  @Length(10, 5000, { message: 'Deskripsi harus 10–5.000 karakter.' })
  description!: string;
  @ApiProperty() @IsUUID('all', { message: 'Pilih kategori yang valid.' }) category_id!: string;
  @ApiPropertyOptional({ enum: TicketPriority })
  @IsOptional()
  @IsEnum(TicketPriority)
  priority?: TicketPriority;
}
export class UpdateTicketDto {
  @ApiPropertyOptional({ enum: TicketStatus })
  @optional
  @IsEnum(TicketStatus)
  status?: TicketStatus;
  @ApiPropertyOptional({ enum: TicketPriority })
  @optional
  @IsEnum(TicketPriority)
  priority?: TicketPriority;
  @ApiPropertyOptional() @optional @IsUUID() category_id?: string;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsUUID() assignee_id?: string | null;
  @ApiPropertyOptional() @optional @IsInt() @Min(0) version?: number;
}
export const ticketSorts = ['updated_desc', 'created_desc', 'created_asc', 'priority_desc', 'assignee_asc'] as const;
export const savedFilterScopes = ['mine', 'all'] as const;

export class TicketQueryDto {
  @ApiPropertyOptional({ enum: [...ticketSorts] })
  @IsOptional()
  @IsIn(ticketSorts)
  sort?: (typeof ticketSorts)[number];
  @ApiPropertyOptional({ enum: ['unread', 'read'] })
  @IsOptional()
  @IsEnum({ unread: 'unread', read: 'read' })
  read_state?: 'unread' | 'read';
  @ApiPropertyOptional() @IsOptional() @trim @IsString() @Length(0, 200) search?: string;
  @ApiPropertyOptional({ enum: TicketStatus })
  @IsOptional()
  @IsEnum(TicketStatus)
  status?: TicketStatus;
  @ApiPropertyOptional({ enum: TicketPriority })
  @IsOptional()
  @IsEnum(TicketPriority)
  priority?: TicketPriority;
  @ApiPropertyOptional() @IsOptional() @IsUUID() category_id?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() assignee_id?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() requester_id?: string;
  @ApiPropertyOptional({ description: 'Tanggal tiket dibuat, ISO 8601 inklusif.' })
  @IsOptional()
  @IsDateString({ strict: true })
  created_from?: string;
  @ApiPropertyOptional({ description: 'Tanggal tiket dibuat, ISO 8601 inklusif.' })
  @IsOptional()
  @IsDateString({ strict: true })
  created_to?: string;
  @ApiPropertyOptional({ enum: ['all', 'mine', 'assigned'] })
  @IsOptional()
  @IsEnum({ all: 'all', mine: 'mine', assigned: 'assigned' })
  scope?: string;
  @ApiPropertyOptional()
  @Transform(({ value }) => Number(value))
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100000)
  page = 1;
  @ApiPropertyOptional()
  @Transform(({ value }) => Math.min(Number(value), 100))
  @IsOptional()
  @IsInt()
  @Min(1)
  limit = 20;
}
export class SavedFilterScopeDto {
  @ApiProperty({ enum: [...savedFilterScopes] })
  @IsIn(savedFilterScopes)
  scope!: (typeof savedFilterScopes)[number];
}
export class SaveTicketFilterDto extends OmitType(TicketQueryDto, ['page', 'limit', 'scope']) {
  @ApiProperty({ enum: [...savedFilterScopes] })
  @IsIn(savedFilterScopes)
  scope!: (typeof savedFilterScopes)[number];

  @ApiProperty()
  @trim
  @IsString()
  @Length(1, 60, { message: 'Nama filter harus 1–60 karakter.' })
  name!: string;
}
export class CreateCommentDto {
  @ApiProperty()
  @trim
  @IsString()
  @Length(0, 5000, { message: 'Balasan maksimal 5.000 karakter.' })
  body = '';
  @ApiPropertyOptional()
  @optional
  @IsUUID('all', { message: 'Komentar yang dikutip tidak valid.' })
  quoted_comment_id?: string;
  @ApiPropertyOptional()
  @optional
  @IsUUID('all', { message: 'Identitas pengiriman balasan tidak valid.' })
  client_request_id?: string;
  @ApiPropertyOptional({
    type: [String],
    description: 'Target mention berformat user:<id> atau group:<id>.',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    if (typeof value !== 'string') return value;
    try {
      return JSON.parse(value) as unknown;
    } catch {
      return value;
    }
  })
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  @Matches(/^(user|group):[0-9a-f-]{36}$/i, { each: true })
  mentions?: string[];
  @ApiPropertyOptional({ description: 'Konfirmasi akses baru yang dikembalikan oleh percobaan pengiriman.' })
  @IsOptional()
  @Matches(/^[0-9a-f]{64}$/)
  mention_confirmation?: string;
}
export class RegisterDto {
  @ApiProperty()
  @trim
  @IsString()
  @Length(2, 100, { message: 'Nama harus 2–100 karakter.' })
  name!: string;
  @ApiProperty() @email @IsEmail({}, { message: 'Email tidak valid.' }) email!: string;
  @ApiProperty()
  @IsString()
  @Length(8, 128, { message: 'Kata sandi harus 8–128 karakter.' })
  password!: string;
}
export class CreateUserDto extends RegisterDto {
  @ApiProperty({ enum: Role }) @IsEnum(Role) role!: Role;
}
export class UpdateUserDto {
  @ApiPropertyOptional()
  @optional
  @trim
  @IsString()
  @Length(2, 100, { message: 'Nama harus 2–100 karakter.' })
  name?: string;
  @ApiPropertyOptional()
  @optional
  @email
  @IsEmail({}, { message: 'Email tidak valid.' })
  email?: string;
  @ApiPropertyOptional()
  @optional
  @IsString()
  @Length(8, 128, { message: 'Kata sandi harus 8–128 karakter.' })
  password?: string;
  @ApiPropertyOptional({ enum: Role }) @optional @IsEnum(Role) role?: Role;
  @ApiPropertyOptional() @optional @IsBoolean() is_active?: boolean;
}
export class CreateCategoryDto {
  @ApiProperty()
  @trim
  @IsString()
  @Length(1, 100, { message: 'Nama kategori harus 1–100 karakter.' })
  name!: string;
}
export class UpdateCategoryDto {
  @ApiPropertyOptional()
  @optional
  @trim
  @IsString()
  @Length(1, 100, { message: 'Nama kategori harus 1–100 karakter.' })
  name?: string;
  @ApiPropertyOptional() @optional @IsBoolean() is_active?: boolean;
}
export class CreateTeamGroupDto {
  @ApiProperty()
  @trim
  @IsString()
  @Length(2, 100, { message: 'Nama grup harus 2–100 karakter.' })
  name!: string;
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMinSize(1, { message: 'Grup harus memiliki minimal satu anggota.' })
  @ArrayMaxSize(500)
  @IsUUID('all', { each: true })
  user_ids!: string[];
}
export class UpdateTeamGroupDto {
  @ApiPropertyOptional()
  @optional
  @trim
  @IsString()
  @Length(2, 100, { message: 'Nama grup harus 2–100 karakter.' })
  name?: string;
  @ApiPropertyOptional({ type: [String] })
  @optional
  @IsArray()
  @ArrayMinSize(1, { message: 'Grup harus memiliki minimal satu anggota.' })
  @ArrayMaxSize(500)
  @IsUUID('all', { each: true })
  user_ids?: string[];
}

export class ReadTicketDto {
  @ApiProperty() @IsInt() @Min(0) version!: number;
}
export class CreateReminderDto {
  @ApiProperty() @IsUUID() ticket_id!: string;
  @ApiProperty() @IsDateString({ strict: true }) due_at!: string;
  @ApiPropertyOptional() @IsOptional() @trim @IsString() @Length(0, 300) note?: string;
}
export class UpdateReminderDto {
  @ApiPropertyOptional() @IsOptional() @IsDateString({ strict: true }) due_at?: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() completed?: boolean;
  @ApiPropertyOptional() @IsOptional() @trim @IsString() @Length(0, 300) note?: string;
}
export class TaskQueryDto {
  @ApiPropertyOptional({ enum: TaskStatus })
  @IsOptional()
  @IsEnum(TaskStatus)
  status?: TaskStatus;

  @ApiPropertyOptional({ enum: TaskPriority })
  @IsOptional()
  @IsEnum(TaskPriority)
  priority?: TaskPriority;

  @ApiPropertyOptional({ description: 'Tanggal mulai terjadwal, ISO 8601.' })
  @IsOptional()
  @IsDateString({ strict: true })
  from?: string;

  @ApiPropertyOptional({ description: 'Tanggal mulai terjadwal, ISO 8601.' })
  @IsOptional()
  @IsDateString({ strict: true })
  to?: string;

  @ApiPropertyOptional()
  @Transform(({ value }) => Number(value))
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100000)
  page = 1;

  @ApiPropertyOptional()
  @Transform(({ value }) => Number(value))
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;
}

export class TaskExportQueryDto extends TaskQueryDto {
  @ApiPropertyOptional({ enum: ['id-ID', 'en-US'] })
  @IsOptional()
  @IsIn(['id-ID', 'en-US'])
  locale?: 'id-ID' | 'en-US';
}

// Source links can point to local tickets and intranet hosts.
const taskSourceUrl = { require_protocol: true, require_tld: false, protocols: ['http', 'https'] };

export class CreateTaskDto {
  @ApiProperty()
  @trim
  @IsString()
  @Length(1, 160, { message: 'Judul task harus 1–160 karakter.' })
  title!: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsUrl(taskSourceUrl, { message: 'Masukkan tautan HTTP atau HTTPS yang valid.' })
  source_url?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsDateString({ strict: true })
  scheduled_start?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsDateString({ strict: true })
  scheduled_end?: string | null;

  @ApiPropertyOptional({ enum: TaskPriority })
  @IsOptional()
  @IsEnum(TaskPriority)
  priority?: TaskPriority;

  @ApiPropertyOptional({ nullable: true, description: 'Menit sebelum waktu mulai, maksimum satu tahun.' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(525600)
  reminder_minutes?: number | null;
}

export class UpdateTaskDto {
  @ApiPropertyOptional()
  @optional
  @trim
  @IsString()
  @Length(1, 160, { message: 'Judul task harus 1–160 karakter.' })
  title?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsUrl(taskSourceUrl, { message: 'Masukkan tautan HTTP atau HTTPS yang valid.' })
  source_url?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsDateString({ strict: true })
  scheduled_start?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsDateString({ strict: true })
  scheduled_end?: string | null;

  @ApiPropertyOptional({ enum: TaskPriority })
  @optional
  @IsEnum(TaskPriority)
  priority?: TaskPriority;

  @ApiPropertyOptional({ nullable: true, description: 'Menit sebelum waktu mulai, maksimum satu tahun.' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(525600)
  reminder_minutes?: number | null;
}

export class StartTaskTimerDto {
  @ApiPropertyOptional({ description: 'Konfirmasi untuk menjeda timer task lain yang sedang berjalan.' })
  @IsOptional()
  @IsBoolean()
  pause_current?: boolean;
}

export class CorrectTaskDurationDto {
  @ApiProperty({ description: 'Durasi aktual total dalam detik.' })
  @IsInt()
  @Min(0)
  @Max(315360000)
  actual_duration_seconds!: number;
}

export class LinkTicketDto {
  @ApiProperty({ description: 'Nomor HD-, ID tiket, atau URL detail/preview.' })
  @trim
  @IsString()
  @Length(1, 500)
  reference!: string;
  @ApiPropertyOptional({ enum: ['RELATED', 'RECURRENCE'] })
  @IsOptional()
  @IsEnum({ RELATED: 'RELATED', RECURRENCE: 'RECURRENCE' })
  relation?: 'RELATED' | 'RECURRENCE';
}
