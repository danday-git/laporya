import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { Request } from 'express';
import '../types/session.types.js';

/**
 * Ambil pengguna yang sudah diverifikasi untuk request ini.
 *
 * Penggunaan:
 * @Get('me')
 * getProfile(@CurrentUser() user: SessionUser) { ... }
 */
export const CurrentUser = createParamDecorator((_data: unknown, ctx: ExecutionContext) => {
  const request = ctx.switchToHttp().getRequest<Request>();
  return request.authUser;
});
