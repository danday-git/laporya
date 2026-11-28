import { describe, expect, it } from 'vitest';
import { envValidationSchema } from '../../dist/src/config/env.validation.js';

describe('deployment environment', () => {
  const valid = {
    NODE_ENV: 'production',
    DATABASE_URL: 'postgresql://localhost/lapor_ya',
    SESSION_SECRET: 'a-local-test-secret-that-is-at-least-32-characters',
    FRONTEND_URL: 'https://helpdesk.example.test:8443',
  };

  it('accepts an HTTPS origin and validates the proxy count', () => {
    expect(envValidationSchema.validate(valid).error).toBeUndefined();
    expect(envValidationSchema.validate({ ...valid, TRUST_PROXY_HOPS: '2' }).value.TRUST_PROXY_HOPS).toBe(2);
    expect(envValidationSchema.validate({ ...valid, TRUST_PROXY_HOPS: '3' }).error).toBeDefined();
  });

  it('rejects insecure origins, paths, sample secrets and demo mode in production', () => {
    for (const invalid of [
      { FRONTEND_URL: 'http://helpdesk.example.test' },
      { FRONTEND_URL: 'https://helpdesk.example.test/path' },
      { SESSION_SECRET: 'REPLACE_WITH_RANDOM_SECRET_AT_LEAST_32_CHARS' },
      { DEMO_MODE: 'true' },
    ]) {
      expect(envValidationSchema.validate({ ...valid, ...invalid }).error).toBeDefined();
    }
  });
  it('accepts PUBLIC_DEMO in production but keeps DEMO_MODE off', () => {
    expect(envValidationSchema.validate({ ...valid, PUBLIC_DEMO: 'true' }).error).toBeUndefined();
    expect(envValidationSchema.validate({ ...valid }).value.PUBLIC_DEMO).toBe('false');
    expect(envValidationSchema.validate({ ...valid, PUBLIC_DEMO: 'yes' }).error).toBeDefined();
    expect(envValidationSchema.validate({ ...valid, PUBLIC_DEMO: 'true', DEMO_MODE: 'true' }).error).toBeDefined();
  });
});
