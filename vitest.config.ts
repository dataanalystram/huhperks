import path from 'node:path';
import { defineWorkersProject, readD1Migrations } from '@cloudflare/vitest-pool-workers/config';
import { defineConfig } from 'vitest/config';

const TEST_SECRET = '1x0000000000000000000000000000000AA';
/**
 * Outbound stand-in for Turnstile Siteverify, answering the way Cloudflare answers for the public test secret:
 * any non-empty token passes, except the literal 'turnstile-fail', which is rejected so the failure path is tested.
 * Every other outbound request fails loudly (integration tests never touch the network; google-mode uses fetchMock).
 */
async function outbound(req: Request): Promise<Response> {
  const u = new URL(req.url);
  if (u.origin === 'https://challenges.cloudflare.com' && u.pathname === '/turnstile/v0/siteverify' && req.method === 'POST') {
    const b = (await req.json().catch(() => ({}))) as { secret?: string; response?: string };
    const ok = b.secret === TEST_SECRET && !!b.response && b.response !== 'turnstile-fail';
    return Response.json(
      ok
        ? { success: true, 'error-codes': [], hostname: 'example.com', metadata: { result_with_testing_key: true } }
        : { success: false, 'error-codes': [b.response ? 'invalid-input-response' : 'missing-input-response'] },
    );
  }
  return new Response(`blocked outbound request in tests: ${u.origin}`, { status: 599 });
}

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
            name: 'integration', testTimeout: 60000, hookTimeout: 60000, // route-sweep tests (authz matrix, contracts) make 100+ sequential calls; 20 s was flaky on cold runners
            include: ['tests/integration/**/*.test.ts'],
            setupFiles: ['./tests/integration/apply-migrations.ts'],
            poolOptions: {
              workers: {
                singleWorker: true,
                isolatedStorage: true,
                miniflare: {
                  compatibilityDate: '2026-12-01',
                  compatibilityFlags: ['nodejs_compat'],
                  outboundService: outbound,
                  d1Databases: ['DB'],
                  bindings: {
                    TEST_MIGRATIONS: migrations,
                    APP_ENV: 'test',
                    APP_ORIGIN: 'https://perks.test',
                    WALLET_MODE: 'mock',
                    SIGNUP_ENABLED: 'true',
                    APPLE_WALLET_ENABLED: 'false',
                    // Test-only master key (not a secret: it signs nothing outside this test runtime).
                    WEBHOOK_SIGNING_MASTER: 'test-only-webhook-master-key-0123456789abcdefghijklmnop',
                    // Cloudflare's public always-pass TEST keys; Siteverify itself is answered by `outbound` above.
                    TURNSTILE_SITE_KEY: '1x00000000000000000000AA',
                    TURNSTILE_SECRET_KEY: TEST_SECRET,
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
