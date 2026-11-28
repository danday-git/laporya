import { Injectable, ServiceUnavailableException, UnauthorizedException, type OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, Role } from '@prisma/client';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { prismaAdapter } from '@better-auth/prisma-adapter';
import * as argon2 from 'argon2';
import { betterAuth } from 'better-auth';
import { createAuthEndpoint } from 'better-auth/api';
import { deleteSessionCookie, setSessionCookie } from 'better-auth/cookies';
import { z } from 'zod';
import type { LoginDto, RegisterDto } from '../common/dto.js';
import type { SessionUser } from '../common/types/session.types.js';
import {
  DEMO_EMAIL_DOMAIN, DEMO_MAX_ACTIVE_SESSIONS, DEMO_POOL, DEMO_REFUSAL, DEMO_SAFE_EMAIL_SQL, DEMO_SESSION_MS,
  isPublicDemo, type DemoRole,
} from '../demo/demo.config.js';
import { PrismaService } from '../database/prisma.service.js';

export const publicUser = {
  id: true,
  name: true,
  email: true,
  role: true,
  isActive: true,
} as const;

export const AUTH_COOKIE = 'lapor-ya.session_token';

const googleUnavailable = 'Login Google belum tersedia. Hubungi admin untuk mengaktifkannya.';
const authPath = '/api/v1/auth';
type GoogleConfig = { clientId: string; clientSecret: string };

export function hashPassword(password: string) {
  return argon2.hash(password, { type: argon2.argon2id, memoryCost: 65536, timeCost: 3, parallelism: 1 });
}

function profile(user: SessionUser): SessionUser {
  const { id, name, email, role, isActive } = user;
  return { id, name, email, role, isActive };
}

function createAuth(db: PrismaService, secret: string, baseURL: string, secure: boolean, google?: GoogleConfig) {
  const dummyHash = argon2.hash(randomBytes(32), { type: argon2.argon2id });
  return betterAuth({
    baseURL,
    basePath: authPath,
    secret,
    database: prismaAdapter(db, { provider: 'postgresql', transaction: true }),
    emailAndPassword: { enabled: false, disableSignUp: true },
    socialProviders: google ? { google: {
      ...google, includeGrantedScopes: false, accessType: 'online', overrideUserInfoOnSignIn: false,
    } } : {},
    onAPIError: { errorURL: new URL('/login', baseURL).toString() },
    account: {
      modelName: 'authAccount',
      accountLinking: { enabled: false },
      storeStateStrategy: 'database',
      updateAccountOnSignIn: false,
    },
    verification: { modelName: 'authVerification' },
    session: {
      modelName: 'authSession',
      expiresIn: 8 * 60 * 60,
      disableSessionRefresh: true,
      additionalFields: { authVersion: { type: 'number', required: true, input: false } },
    },
    user: {
      additionalFields: {
        role: { type: 'string', required: true, input: false, defaultValue: Role.EMPLOYEE },
        isActive: { type: 'boolean', required: true, input: false, defaultValue: false },
        authVersion: { type: 'number', required: true, input: false, defaultValue: 0 },
      },
    },
    databaseHooks: {
      user: { create: { before: async (user) => {
        if (!user.emailVerified) return false;
        return { data: {
          ...user, name: user.name.trim().slice(0, 100) || user.email.split('@')[0],
          image: null, role: Role.EMPLOYEE, isActive: false, authVersion: 0,
        } };
      } } },
      account: { create: { before: async (account) => ({
        data: {
          ...account, accessToken: null, refreshToken: null, idToken: null,
          accessTokenExpiresAt: null, refreshTokenExpiresAt: null,
        },
      }) } },
      session: { create: { before: async (session) => {
        // The email flow already captured its access version before checking the password.
        if (typeof session.authVersion === 'number') return;
        const user = await db.user.findFirst({
          where: {
            id: session.userId, isActive: true, deletedAt: null,
            authAccounts: { some: { providerId: 'google' } },
          },
          select: { authVersion: true },
        });
        if (!user) return false;
        return { data: { ...session, authVersion: user.authVersion } };
      } } },
    },
    advanced: {
      useSecureCookies: secure,
      defaultCookieAttributes: { sameSite: 'strict' },
      cookies: {
        session_token: { name: AUTH_COOKIE },
        state: { attributes: { sameSite: 'lax' } },
      },
      ipAddress: { disableIpTracking: true },
      database: { generateId: () => randomUUID() },
    },
    plugins: [{
      id: 'lapor-ya-access',
      endpoints: {
        login: createAuthEndpoint.serverOnly({
          method: 'POST',
          body: z.object({ email: z.string().max(254), password: z.string().min(1).max(128) }),
        }, async (ctx) => {
          // Account administration owns credential hashes and access versions.
          const user = await db.user.findUnique({ where: { email: ctx.body.email } });
          const valid = await argon2.verify(user?.passwordHash ?? (await dummyHash), ctx.body.password);
          if (!user?.isActive || user.deletedAt || !user.passwordHash || !valid) return null;

          const priorToken = await ctx.getSignedCookie(ctx.context.authCookies.sessionToken.name, secret);
          if (priorToken) await ctx.context.internalAdapter.deleteSession(priorToken);
          await db.authSession.deleteMany({ where: { expiresAt: { lte: new Date() } } });
          const session = await ctx.context.internalAdapter.createSession(
            user.id, false, { authVersion: user.authVersion }, true,
          );
          if (!session) throw new UnauthorizedException('Sesi gagal dibuat. Silakan coba lagi.');
          // Capture the version that was verified, so a concurrent revocation wins.
          await setSessionCookie(ctx, { session, user: profileForCookie(user) }, false);
          return { user: profile(user), token: session.token };
        }),
        // Guest sessions for the public demo: short-lived, pooled, no password involved.
        demoLogin: createAuthEndpoint.serverOnly({
          method: 'POST',
          body: z.object({ userId: z.string().max(64) }),
        }, async (ctx) => {
          const user = await db.user.findUnique({ where: { id: ctx.body.userId } });
          if (!user?.isActive || user.deletedAt || !user.email.endsWith(`@${DEMO_EMAIL_DOMAIN}`)) return null;
          const priorToken = await ctx.getSignedCookie(ctx.context.authCookies.sessionToken.name, secret);
          if (priorToken) await ctx.context.internalAdapter.deleteSession(priorToken);
          await db.authSession.deleteMany({ where: { expiresAt: { lte: new Date() } } });
          const expiresAt = new Date(Date.now() + DEMO_SESSION_MS);
          const session = await ctx.context.internalAdapter.createSession(
            user.id, false, { authVersion: user.authVersion, expiresAt }, true,
          );
          if (!session) throw new UnauthorizedException('Sesi gagal dibuat. Silakan coba lagi.');
          await setSessionCookie(ctx, { session, user: profileForCookie(user) }, false);
          return { user: profile(user), token: session.token, expiresAt };
        }),
        logout: createAuthEndpoint.serverOnly({ method: 'POST' }, async (ctx) => {
          const token = await ctx.getSignedCookie(ctx.context.authCookies.sessionToken.name, secret);
          if (token) await ctx.context.internalAdapter.deleteSession(token);
          deleteSessionCookie(ctx);
          return null;
        }),
      },
    }],
  });
}

function profileForCookie(user: SessionUser & {
  emailVerified: boolean; image: string | null; createdAt: Date; updatedAt: Date;
}) {
  const { id, name, email, emailVerified, image, createdAt, updatedAt } = user;
  return { id, name, email, emailVerified, image, createdAt, updatedAt };
}

@Injectable()
export class AuthService implements OnApplicationBootstrap {
  private readonly secret: string;
  private readonly auth: ReturnType<typeof createAuth>;
  private readonly origin: string;
  readonly googleEnabled: boolean;

  constructor(private readonly db: PrismaService, config: ConfigService) {
    this.secret = config.getOrThrow<string>('SESSION_SECRET');
    this.origin = config.get<string>('FRONTEND_URL', 'http://localhost:5173');
    const clientId = config.get<string>('GOOGLE_CLIENT_ID');
    const clientSecret = config.get<string>('GOOGLE_CLIENT_SECRET');
    const google = clientId && clientSecret ? { clientId, clientSecret } : undefined;
    this.googleEnabled = !!google;
    this.auth = createAuth(
      db, this.secret, this.origin, config.get<string>('NODE_ENV') === 'production', google,
    );
  }

  async onApplicationBootstrap() {
    // The public demo must never run against a database that holds real accounts.
    if (isPublicDemo()) {
      const [{ n }] = await this.db.$queryRawUnsafe<{ n: bigint }[]>(
        `SELECT count(*) AS n FROM users WHERE ${DEMO_SAFE_EMAIL_SQL}`);
      if (Number(n) > 0) throw new Error(DEMO_REFUSAL);
    }
    // Fail before serving requests if the session migration has not run.
    await Promise.all([
      this.db.user.findFirst({ select: { emailVerified: true, image: true } }),
      this.db.authSession.findFirst({ select: { id: true, authVersion: true, expiresAt: true } }),
      this.db.authAccount.findFirst({ select: { id: true, providerId: true } }),
      this.db.authVerification.findFirst({ select: { id: true, identifier: true } }),
    ]);
  }

  private csrf(token: string) {
    return createHmac('sha256', this.secret).update('lapor-ya:csrf:').update(token).digest('hex');
  }

  async register(dto: RegisterDto) {
    const passwordHash = await hashPassword(dto.password);
    try {
      await this.db.user.create({
        data: { name: dto.name, email: dto.email, passwordHash, role: Role.EMPLOYEE, isActive: false },
        select: { id: true },
      });
    } catch (error) {
      // Return the same acknowledgement for an already registered address.
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') throw error;
    }
  }

  async startGoogle(headers: Headers) {
    if (!this.googleEnabled) throw new ServiceUnavailableException(googleUnavailable);
    const loginUrl = new URL('/login', this.origin).toString();
    const { response, headers: resultHeaders } = await this.auth.api.signInSocial({
      headers,
      body: { provider: 'google', callbackURL: loginUrl, errorCallbackURL: loginUrl, disableRedirect: true },
      returnHeaders: true,
    });
    if (!response.url || new URL(response.url).origin !== 'https://accounts.google.com')
      throw new ServiceUnavailableException(googleUnavailable);
    return { url: response.url, cookies: resultHeaders.getSetCookie() };
  }

  async finishGoogle(headers: Headers, query: URLSearchParams) {
    const loginUrl = new URL('/login', this.origin);
    if (!this.googleEnabled) return { url: loginUrl.toString(), cookies: [] };
    const result = await this.auth.api.callbackOAuth({
      headers, method: 'GET', params: { id: 'google' },
      query: Object.fromEntries(query), asResponse: true,
    });
    const location = result.headers.get('location');
    const error = location ? new URL(location, this.origin).searchParams.get('error') : 'failed';
    if (error) {
      const status = error === 'unable_to_create_session' ? 'approval'
        : error === 'account_not_linked' ? 'use-password' : 'failed';
      loginUrl.searchParams.set('google', status);
    }
    return { url: loginUrl.toString(), cookies: result.headers.getSetCookie() };
  }

  async login(dto: LoginDto, headers: Headers) {
    const { headers: resultHeaders, response } = await this.auth.api.login({
      body: dto, headers, returnHeaders: true,
    });
    if (!response) throw new UnauthorizedException('Email atau kata sandi tidak sesuai.');
    return {
      user: response.user, csrfToken: this.csrf(response.token), cookies: resultHeaders.getSetCookie(),
    };
  }

  async getSession(headers: Headers) {
    const result = await this.auth.api.getSession({ headers, query: { disableRefresh: true } });
    if (!result?.user.isActive || result.session.authVersion !== result.user.authVersion) return null;
    return {
      user: profile(result.user), csrfToken: this.csrf(result.session.token), expiresAt: result.session.expiresAt,
    };
  }

  /** Starts a guest session on the least-used pooled account of the chosen role. */
  async demoLogin(role: DemoRole, headers: Headers) {
    if (!isPublicDemo()) throw new ServiceUnavailableException('Demo publik tidak aktif.');
    const pool = DEMO_POOL[role];
    const now = new Date();
    const active = await this.db.authSession.count({
      where: { expiresAt: { gt: now }, user: { email: { endsWith: `@${DEMO_EMAIL_DOMAIN}` } } },
    });
    if (active >= DEMO_MAX_ACTIVE_SESSIONS)
      throw new ServiceUnavailableException('Demo sedang penuh. Coba lagi dalam beberapa menit.');
    const accounts = await this.db.user.findMany({
      where: {
        role, isActive: true, deletedAt: null,
        email: { startsWith: `${pool.prefix}-`, endsWith: `@${DEMO_EMAIL_DOMAIN}` },
      },
      select: { id: true, _count: { select: { authSessions: { where: { expiresAt: { gt: now } } } } } },
    });
    if (!accounts.length) throw new ServiceUnavailableException('Akun demo belum disiapkan. Hubungi pemilik demo.');
    const least = Math.min(...accounts.map((a) => a._count.authSessions));
    const candidates = accounts.filter((a) => a._count.authSessions === least);
    const chosen = candidates[Math.floor(Math.random() * candidates.length)];
    const { headers: resultHeaders, response } = await this.auth.api.demoLogin({
      body: { userId: chosen.id }, headers, returnHeaders: true,
    });
    if (!response) throw new UnauthorizedException('Sesi gagal dibuat. Silakan coba lagi.');
    return {
      user: response.user, csrfToken: this.csrf(response.token), cookies: resultHeaders.getSetCookie(),
      expiresAt: response.expiresAt,
    };
  }

  async logout(headers: Headers) {
    const result = await this.auth.api.logout({ headers, returnHeaders: true });
    return result.headers.getSetCookie();
  }
}
