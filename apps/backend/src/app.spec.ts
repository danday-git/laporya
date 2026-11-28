import { Test, type TestingModule } from '@nestjs/testing';
import { describe, expect, it, vi } from 'vitest';
import { ReportsService } from '../dist/src/reports/reports.module.js';
import { WorkspaceSettingsService } from '../dist/src/settings/settings.module.js';

describe('application module dependencies', () => {
  it('resolves reports and settings through the real application module without a database connection', async () => {
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('DATABASE_URL', 'postgresql://test:test@127.0.0.1:1/module_test');
    vi.stubEnv('SESSION_SECRET', 'module-test-secret-with-at-least-32-characters');
    let moduleRef: TestingModule | undefined;
    try {
      const { AppModule } = await import('../dist/src/app.module.js');
      moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
      expect(moduleRef.get(ReportsService)).toBeInstanceOf(ReportsService);
      expect(moduleRef.get(WorkspaceSettingsService)).toBeInstanceOf(WorkspaceSettingsService);
    } finally {
      await moduleRef?.close();
      vi.unstubAllEnvs();
    }
  });
});
