import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import { ROLES_KEY, Role } from '../decorators/roles.decorator.js';
import '../types/session.types.js';

/**
 * Guard RBAC yang memeriksa role yang diverifikasi untuk request ini.
 *
 * - Jika tidak ada @Roles() decorator pada handler → akses diizinkan (hanya butuh auth).
 * - Jika role pengguna tidak ada dalam @Roles() → 403.
 *
 * Harus digunakan setelah AuthGuard (session sudah divalidasi).
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<Role[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    // Tidak ada @Roles() → semua role yang sudah auth bisa akses
    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest<Request>();
    const user = request.authUser;

    if (!user) {
      return false;
    }

    const hasRole = requiredRoles.some((role) => role === user.role);

    if (!hasRole) {
      throw new ForbiddenException('Anda tidak memiliki izin untuk mengakses resource ini.');
    }

    return true;
  }
}
