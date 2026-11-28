import type { SessionUser } from '../common/types/session.types.js';

/**
 * Public demo ("sandbox") settings.
 *
 * The public demo is a separate, disposable deployment. It holds only fictional
 * data, never collects personal data, and resets on a schedule. Visitors enter
 * through pooled guest accounts that cannot be used with a password.
 */
export const DEMO_EMAIL_DOMAIN = 'demo.lapor-ya.invalid';
export const DEMO_SESSION_MS = 30 * 60 * 1000;
export const DEMO_MAX_ACTIVE_SESSIONS = 150;
/** Guests write only short text. Anything larger is an upload attempt. */
export const DEMO_MAX_BODY_BYTES = 64 * 1024;

export const DEMO_POOL = {
  EMPLOYEE: { prefix: 'karyawan', size: 6, label: 'Tamu Karyawan' },
  IT_SUPPORT: { prefix: 'support', size: 3, label: 'Tamu IT Support' },
  ADMIN: { prefix: 'admin', size: 2, label: 'Tamu Admin' },
} as const;
export type DemoRole = keyof typeof DEMO_POOL;
export const DEMO_ROLES = Object.keys(DEMO_POOL) as DemoRole[];

export const demoEmail = (role: DemoRole, index: number) =>
  `${DEMO_POOL[role].prefix}-${index}@${DEMO_EMAIL_DOMAIN}`;

/** Only these addresses may exist in a public-demo database (seed fixtures and guest pool). */
export const DEMO_SAFE_EMAIL_SQL = `NOT (lower(email) LIKE '%@example.com' OR lower(email) LIKE '%@${DEMO_EMAIL_DOMAIN}')`;
export const DEMO_REFUSAL =
  'PUBLIC_DEMO hanya untuk database demo. Ditemukan akun yang bukan akun contoh; proses dihentikan agar data sungguhan tidak terbuka atau terhapus.';

export const isPublicDemo = () => process.env.PUBLIC_DEMO === 'true';
export const isDemoGuest = (user?: Pick<SessionUser, 'email'> | null) =>
  !!user && user.email.toLowerCase().endsWith(`@${DEMO_EMAIL_DOMAIN}`);
