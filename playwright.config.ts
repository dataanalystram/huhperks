import { defineConfig, devices } from '@playwright/test';

const chromium = process.env.CHROMIUM_PATH; // sandbox: /usr/lib/chromium/chromium (CDN downloads blocked)
const base = process.env.E2E_BASE_URL ?? 'http://localhost:8788';

export default defineConfig({
  testDir: 'e2e',
  globalSetup: './e2e/global-setup.ts',
  // CI skips the button audit (~25 min per device, past the job's 30 min cap); run it locally per device
  testIgnore: process.env.E2E_SKIP_AUDIT ? ['**/button-audit.spec.ts'] : undefined,
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  use: {
    baseURL: base,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: chromium ? { executablePath: chromium, args: ['--no-proxy-server'] } : {},
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } },
    { name: 'phone', use: { ...devices['Pixel 7'] } },
    { name: 'iphone', use: { ...devices['iPhone 14'], defaultBrowserType: 'chromium' } }, // iPhone 14 viewport (390px) in Chromium; WebKit isn't installable in the sandbox
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : { command: 'npm run build && npx wrangler d1 migrations apply DB --local && npx wrangler dev --port 8788 --var APP_ORIGIN:http://localhost:8788', url: `${base}/healthz`, reuseExistingServer: true, timeout: 180_000 },
});
