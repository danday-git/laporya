/** Profil yang sudah divalidasi oleh autentikasi untuk request saat ini. */
export interface SessionUser {
  id: string;
  email: string;
  name: string;
  role: string;
  isActive: boolean;
}

declare module 'express-serve-static-core' {
  interface Request {
    authUser?: SessionUser;
    csrfToken?: string;
    /** When the current session expires (set for every authenticated request). */
    authExpiresAt?: Date;
  }
}
