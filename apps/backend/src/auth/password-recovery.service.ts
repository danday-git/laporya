import { BadRequestException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, randomBytes } from 'node:crypto';
import nodemailer from 'nodemailer';
import { PrismaService } from '../database/prisma.service.js';
import { hashPassword } from './auth.service.js';

const prefix = 'password-reset:';
const tokenId = (token: string) => createHash('sha256').update(token).digest('hex');
const invalidLink = 'Tautan reset tidak valid, sudah dipakai, atau kedaluwarsa. Minta tautan baru.';
const unavailable = 'Pengiriman tautan reset belum tersedia. Hubungi admin tempat kerja.';
const linkLifetime = 30 * 60_000;
const resendDelay = 2 * 60_000;

@Injectable()
export class PasswordRecoveryService {
  private readonly logger = new Logger(PasswordRecoveryService.name);
  private readonly origin: string;
  private readonly from?: string;
  private readonly mail?: ReturnType<typeof nodemailer.createTransport>;

  constructor(private readonly db: PrismaService, config: ConfigService) {
    this.origin = config.get<string>('FRONTEND_URL', 'http://localhost:5173');
    this.from = config.get<string>('PASSWORD_RESET_FROM');
    const url = config.get<string>('PASSWORD_RESET_SMTP_URL');
    if (url && this.from) {
      const smtp = new URL(url);
      const secure = smtp.protocol === 'smtps:';
      this.mail = nodemailer.createTransport({
        host: smtp.hostname,
        port: Number(smtp.port || (secure ? 465 : 587)),
        secure,
        requireTLS: !secure && config.get('NODE_ENV') === 'production',
        auth: smtp.username ? {
          user: decodeURIComponent(smtp.username), pass: decodeURIComponent(smtp.password),
        } : undefined,
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 15_000,
        disableFileAccess: true,
        disableUrlAccess: true,
      });
    }
  }

  get enabled() {
    return this.mail !== undefined;
  }

  request(email: string) {
    if (!this.mail) throw new ServiceUnavailableException(unavailable);
    // Acknowledge requests without waiting for the account lookup or SMTP.
    void this.deliver(email).catch(() => this.logger.warn('Password reset email could not be delivered.'));
  }

  private async deliver(email: string) {
    const user = await this.db.user.findFirst({
      where: { email, isActive: true, deletedAt: null, passwordHash: { not: null } },
      select: { id: true, email: true, authVersion: true },
    });
    if (!user) return;

    const identifier = prefix + user.id;
    const token = randomBytes(32).toString('base64url');
    const id = tokenId(token);
    const issued = await this.db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${identifier}, 0))`;
      const now = new Date();
      const recent = await tx.authVerification.findFirst({
        where: { identifier, createdAt: { gt: new Date(now.getTime() - resendDelay) } },
        select: { id: true },
      });
      if (recent) return false;
      await tx.authVerification.deleteMany({
        where: { identifier: { startsWith: prefix }, expiresAt: { lte: now } },
      });
      await tx.authVerification.create({
        data: { id, identifier, value: String(user.authVersion), expiresAt: new Date(now.getTime() + linkLifetime) },
      });
      return true;
    });
    if (!issued) return;

    const link = new URL('/login', this.origin);
    link.hash = new URLSearchParams({ reset: token }).toString();
    try {
      await this.mail!.sendMail({
        from: this.from,
        to: user.email,
        subject: 'Atur ulang kata sandi Lapor YA!',
        text: `Buka tautan ini untuk membuat kata sandi baru:\n${link}\n\nTautan berlaku 30 menit dan hanya bisa dipakai sekali. Abaikan pesan ini jika Anda tidak meminta reset.`,
      });
    } catch (error) {
      await this.db.authVerification.deleteMany({ where: { id, identifier } });
      throw error;
    }
  }

  async reset(token: string, password: string) {
    const id = tokenId(token);
    const entry = await this.db.authVerification.findFirst({
      where: { id, identifier: { startsWith: prefix }, expiresAt: { gt: new Date() } },
    });
    if (!entry) throw new BadRequestException(invalidLink);

    const passwordHash = await hashPassword(password);
    const userId = entry.identifier.slice(prefix.length);
    await this.db.$transaction(async (tx) => {
      const used = await tx.authVerification.deleteMany({
        where: { id, identifier: entry.identifier, expiresAt: { gt: new Date() } },
      });
      if (!used.count) throw new BadRequestException(invalidLink);
      const updated = await tx.user.updateMany({
        where: {
          id: userId, authVersion: Number(entry.value), isActive: true, deletedAt: null,
          passwordHash: { not: null },
        },
        data: { passwordHash, authVersion: { increment: 1 } },
      });
      if (!updated.count) throw new BadRequestException(invalidLink);
      await tx.authSession.deleteMany({ where: { userId } });
    });
  }
}
