import path from 'node:path';
import { defineWorkersProject, readD1Migrations } from '@cloudflare/vitest-pool-workers/config';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      {
        test: { name: 'unit', include: ['tests/unit/**/*.test.ts'], environment: 'node' },
      },
      defineWorkersProject(async () => {
        const migrations = await readD1Migrations(path.join(__dirname, 'migrations'));
        return {
          test: {
            name: 'integration',
            include: ['tests/integration/**/*.test.ts'],
            setupFiles: ['./tests/integration/apply-migrations.ts'],
            poolOptions: {
              workers: {
                singleWorker: true,
                isolatedStorage: true,
                miniflare: {
                  compatibilityDate: '2025-12-01',
                  compatibilityFlags: ['nodejs_compat'],
                  d1Databases: ['DB'],
                  bindings: {
                    TEST_MIGRATIONS: migrations,
                    APP_ENV: 'test',
                    APP_ORIGIN: 'https://perks.test',
                    WALLET_MODE: 'mock',
                    SIGNUP_ENABLED: 'true',
                    APPLE_WALLET_ENABLED: 'false',
                  },
                },
                main: './src/worker/index.ts',
              },
            },
          },
        };
      }),
    ],
  },
});
