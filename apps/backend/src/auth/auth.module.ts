import {
  Controller,
  Get,
  HttpCode,
  Module,
  Post,
  Body,
  Req,
  Res,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { normalizeIp, Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { fromNodeHeaders } from 'better-auth/node';
import { DemoLoginDto, ForgotPasswordDto, LoginDto, RegisterDto, ResetPasswordDto } from '../common/dto.js';
import { Public } from '../common/decorators/public.decorator.js';
import { ApiErrors } from '../common/decorators/api-errors.decorator.js';
import { AuthService } from './auth.service.js';
import { DEMO_ROLES, isPublicDemo, type DemoRole } from '../demo/demo.config.js';
import { PasswordRecoveryService } from './password-recovery.service.js';
@ApiTags('auth')
@ApiErrors()
@ApiCookieAuth()
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService, private readonly recovery: PasswordRecoveryService) {}
  @Public()
  @Get('methods')
  methods() {
    const demo = isPublicDemo();
    return {
      google: !demo && this.auth.googleEnabled,
      passwordReset: !demo && this.recovery.enabled,
      demo,
    };
  }

  @Public()
  @Post('forgot-password')
  @HttpCode(202)
  @Throttle({ default: { limit: 5, ttl: 900_000 } })
  forgotPassword(@Body() dto: ForgotPasswordDto) {
    this.recovery.request(dto.email);
    return { message: 'Jika akun dapat dipulihkan, tautan reset akan dikirim ke email tersebut.' };
  }

  @Public()
  @Post('reset-password')
  @HttpCode(200)
  @Throttle({ default: { limit: 8, ttl: 900_000 } })
  async resetPassword(@Body() dto: ResetPasswordDto) {
    await this.recovery.reset(dto.token, dto.password);
    return { message: 'Kata sandi berhasil diperbarui. Silakan masuk kembali.' };
  }

  @Public()
  @Post('register')
  @HttpCode(202)
  @Throttle({ default: { limit: 5, ttl: 900_000 } })
  async register(@Body() dto: RegisterDto) {
    await this.auth.register(dto);
    return { message: 'Jika pendaftaran baru dapat diproses, akun menunggu aktivasi admin.' };
  }

  @Public()
  @Post('google')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 900_000 } })
  async google(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const { url, cookies } = await this.auth.startGoogle(fromNodeHeaders(req.headers));
    res.append('Set-Cookie', cookies);
    return { url };
  }

  @Public()
  @Get('callback/google')
  async googleCallback(@Req() req: Request, @Res() res: Response) {
    const query = new URL(req.originalUrl, 'http://localhost').searchParams;
    const { url, cookies } = await this.auth.finishGoogle(fromNodeHeaders(req.headers), query);
    if (cookies.length) res.append('Set-Cookie', cookies);
    res.redirect(303, url);
  }

  @Public()
  @Post('login')
  @HttpCode(200)
  @Throttle({ default: {
    limit: 10,
    ttl: 900_000,
    getTracker: (raw) => {
      const request = raw as Request;
      return `ip:${normalizeIp(request.ip ?? request.socket.remoteAddress ?? '')}`;
    },
  } })
  @ApiOperation({ summary: 'Masuk dengan email dan kata sandi' })
  @ApiResponse({ status: 200, description: 'Sesi dibuat; CSRF token tersedia.' })
  @ApiResponse({ status: 429, description: 'Batas sepuluh percobaan dalam lima belas menit.' })
  async login(@Body() dto: LoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const { user, csrfToken, cookies } = await this.auth.login(dto, fromNodeHeaders(req.headers));
    res.append('Set-Cookie', cookies);
    return {
      user,
      csrfToken,
      workspace: process.env.WORKSPACE_NAME || 'Layanan Internal',
      demo: process.env.DEMO_MODE === 'true',
    };
  }
  @Public()
  @Post('demo')
  @HttpCode(200)
  @Throttle({ default: {
    limit: 20,
    ttl: 3_600_000,
    getTracker: (raw) => {
      const request = raw as Request;
      return `demo-ip:${normalizeIp(request.ip ?? request.socket.remoteAddress ?? '')}`;
    },
  } })
  @ApiOperation({ summary: 'Mulai sesi tamu pada demo publik (30 menit)' })
  @ApiResponse({ status: 503, description: 'Demo publik tidak aktif atau sedang penuh.' })
  async demo(@Body() dto: DemoLoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    if (!DEMO_ROLES.includes(dto.role as DemoRole)) throw new UnprocessableEntityException('Peran demo tidak dikenal.');
    const { user, csrfToken, cookies, expiresAt } = await this.auth.demoLogin(dto.role as DemoRole, fromNodeHeaders(req.headers));
    res.append('Set-Cookie', cookies);
    return {
      user, csrfToken, workspace: process.env.WORKSPACE_NAME || 'Layanan Internal', demo: true,
      publicDemo: true, demoExpiresAt: expiresAt.toISOString(),
    };
  }
  @Get('me')
  @ApiOperation({ summary: 'Profil dan token sesi aktif' })
  me(@Req() req: Request) {
    return {
      user: req.authUser,
      csrfToken: req.csrfToken,
      workspace: process.env.WORKSPACE_NAME || 'Layanan Internal',
      demo: process.env.DEMO_MODE === 'true' || isPublicDemo(),
      publicDemo: isPublicDemo(),
      demoExpiresAt: isPublicDemo() ? req.authExpiresAt?.toISOString() : undefined,
    };
  }
  @Post('logout')
  @HttpCode(200)
  @ApiOperation({ summary: 'Keluar dan invalidasi sesi' })
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    res.append('Set-Cookie', await this.auth.logout(fromNodeHeaders(req.headers)));
    return { message: 'Anda sudah keluar.' };
  }
}
@Module({ controllers: [AuthController], providers: [AuthService, PasswordRecoveryService], exports: [AuthService] })
export class AuthModule {}
