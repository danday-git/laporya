import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import '../common/types/session.types.js';
import {
  DEMO_MAX_BODY_BYTES, isDemoGuest, isPublicDemo,
} from './demo.config.js';
import { guestMayWrite, isClosedPublicRoute } from './demo-policy.js';

const RESTRICTED = 'Aksi ini dinonaktifkan pada demo publik. Data demo bersifat fiktif dan direset berkala.';

/**
 * Runs after the auth guard on every request. It does nothing unless
 * PUBLIC_DEMO=true, so ordinary deployments are unaffected.
 */
@Injectable()
export class DemoGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    if (!isPublicDemo()) return true;
    const request = context.switchToHttp().getRequest<Request>();
    const url = request.originalUrl ?? request.url;

    if (isClosedPublicRoute(request.method, url))
      throw new ForbiddenException('Masuk dengan kata sandi dinonaktifkan pada demo publik. Pilih peran di halaman masuk.');

    if (!isDemoGuest(request.authUser)) return true;
    if (!guestMayWrite(request.method, url)) throw new ForbiddenException(RESTRICTED);

    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method)) {
      const length = Number(request.headers['content-length'] ?? 0);
      const chunked = String(request.headers['transfer-encoding'] ?? '').toLowerCase().includes('chunked');
      if (chunked || length > DEMO_MAX_BODY_BYTES)
        throw new ForbiddenException('Unggah gambar dinonaktifkan pada demo publik.');
    }
    return true;
  }
}
