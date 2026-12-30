// SPDX-License-Identifier: AGPL-3.0-or-later
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: 'list',
  use: { baseURL: 'http://localhost:4319', viewport: { width: 390, height: 780 }, serviceWorkers: 'block' },
  webServer: { command: 'npm run build && npx vite preview --port 4319 --strictPort', url: 'http://localhost:4319', reuseExistingServer: !process.env.CI, timeout: 120_000 },
});
