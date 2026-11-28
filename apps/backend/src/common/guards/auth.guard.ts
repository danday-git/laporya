import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
  ForbiddenException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator.js';
import '../types/session.types.js';
import { timingSafeEqual } from 'node:crypto';

/**
 * Guard global yang memvalidasi session cookie pada setiap request.
 *
 * - Endpoint dengan @Public() dilewati tanpa validasi.
 * - Jika session tidak ada atau user.isActive = false → 401.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    // Cek apakah endpoint ditandai @Public()
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<Request>();
    if (!request.authUser) {
      throw new UnauthorizedException('Autentikasi diperlukan. Silakan login terlebih dahulu.');
    }

    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method)) {
      const token = request.get('x-csrf-token') ?? '';
      const expected = request.csrfToken ?? '';
      if (
        !expected ||
        Buffer.byteLength(token) !== Buffer.byteLength(expected) ||
        !timingSafeEqual(Buffer.from(token), Buffer.from(expected))
      ) {
        throw new ForbiddenException('Token keamanan tidak valid. Muat ulang halaman.');
      }
    }

    return true;
  }
}
