import { randomUUID } from 'node:crypto';
import { mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { defineConfig, devices } from '@playwright/test';

const port = '4317';
const origin = `http://localhost:${port}`;
const executablePath = process.env.PLAYWRIGHT_EXECUTABLE_PATH;

// Cada ejecución genera su propia base de datos de demo. Las de sesiones
// anteriores se retiran aquí, antes de arrancar el servidor, para que no se
// acumulen ficheros huérfanos en .data.
const dataDir = resolve('.data');
mkdirSync(dataDir, { recursive: true });
for (const file of readdirSync(dataDir)) {
  if (!file.startsWith('playwright-')) continue;
  try { rmSync(join(dataDir, file), { force: true }); } catch { /* sigue en uso */ }
}

export default defineConfig({
  testDir: './tests/e2e',
  workers: 1,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: origin,
    locale: 'es-ES',
    timezoneId: 'Europe/Madrid',
    reducedMotion: 'reduce',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], launchOptions: { executablePath } } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
  webServer: {
    command: 'npm start',
    url: `${origin}/api/v1/health`,
    env: {
      APP_DEMO: '1',
      APP_ORIGIN: origin,
      DATA_PATH: resolve('.data', `playwright-${randomUUID()}.sqlite`),
      PORT: port,
    },
    timeout: 30_000,
  },
});
