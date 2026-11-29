import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.browser.ts',
  timeout: 125000,
  workers: 1,
  outputDir: './out/browser',
  use: {
    baseURL: 'http://localhost:4319/rimewake/',
    browserName: 'chromium',
    viewport: { width: 1440, height: 900 },
    reducedMotion: 'reduce',
    launchOptions: { args: ['--enable-webgl', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run preview -- --base /rimewake/ --port 4319 --strictPort',
    url: 'http://localhost:4319/rimewake/',
    timeout: 15000,
  },
});
