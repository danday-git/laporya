import Joi from 'joi';

/**
 * Joi schema untuk validasi environment variables saat aplikasi startup.
 * Jika ada env var wajib yang tidak tersedia, aplikasi akan gagal start
 * dengan pesan error yang jelas.
 */
export const envValidationSchema = Joi.object({
  NODE_ENV: Joi.string().valid('development', 'production', 'test').default('development'),

  PORT: Joi.number().integer().min(1).max(65535).default(3000),
  ATTACHMENT_STORAGE_DIR: Joi.string().min(1).optional(),
  TRUST_PROXY_HOPS: Joi.number().integer().min(1).max(2).default(1),

  // Database — wajib ada
  DATABASE_URL: Joi.string()
    .uri({ scheme: ['postgresql', 'postgres'] })
    .required()
    .description(
      'PostgreSQL connection URL. Contoh: postgresql://user:pass@localhost:5432/lapor_ya',
    ),

  // Session — wajib ada, minimal 32 karakter untuk keamanan
  SESSION_SECRET: Joi.string()
    .min(32)
    .invalid('REPLACE_WITH_RANDOM_SECRET_AT_LEAST_32_CHARS')
    .required()
    .description('Secret untuk signing session cookie. Gunakan string acak minimal 32 karakter.'),

  // Frontend URL untuk CORS (opsional, default ke localhost Vite)
  FRONTEND_URL: Joi.string()
    .custom((value: string, helpers) => {
      try {
        const url = new URL(value);
        if (url.origin === value && ['http:', 'https:'].includes(url.protocol)) return value;
      } catch { /* Report the same validation error for all invalid origins. */ }
      return helpers.error('any.invalid');
    })
    .when('NODE_ENV', {
      is: 'production',
      then: Joi.string().pattern(/^https:\/\//).required(),
      otherwise: Joi.string().default('http://localhost:5173'),
    })
    .description('URL frontend untuk konfigurasi CORS.'),
  // Public sandbox: guest login, restricted writes, scheduled reset. See docs/demo-security.md.
  PUBLIC_DEMO: Joi.string().valid('true', 'false').default('false'),
  DEMO_MODE: Joi.string().when('NODE_ENV', {
    is: 'production',
    then: Joi.string().valid('false'),
    otherwise: Joi.string().valid('true', 'false'),
  }),
  GOOGLE_CLIENT_ID: Joi.string().trim().empty(''),
  GOOGLE_CLIENT_SECRET: Joi.string().trim().empty(''),
  PASSWORD_RESET_SMTP_URL: Joi.string().trim().empty('').uri({ scheme: ['smtp', 'smtps'] }),
  PASSWORD_RESET_FROM: Joi.string().trim().empty('').email({ tlds: { allow: false } }),
}).and('GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET').and('PASSWORD_RESET_SMTP_URL', 'PASSWORD_RESET_FROM');
