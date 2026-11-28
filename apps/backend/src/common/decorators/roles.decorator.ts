import { SetMetadata } from '@nestjs/common';

import { Role } from '@prisma/client';
export { Role } from '@prisma/client';

export const ROLES_KEY = 'roles';

/**
 * Tentukan role yang diizinkan mengakses endpoint ini.
 * Digunakan bersama RolesGuard.
 *
 * Penggunaan:
 * @Roles(Role.ADMIN)
 * @Get('users')
 * getUsers() { ... }
 */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);
