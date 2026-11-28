import { SetMetadata } from '@nestjs/common';

/**
 * Tandai endpoint sebagai publik — AuthGuard tidak akan memvalidasi session.
 *
 * Penggunaan:
 * @Public()
 * @Post('login')
 * login(@Body() dto: LoginDto) { ... }
 */
export const IS_PUBLIC_KEY = 'isPublic';
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
