import { defineConfig } from '@playwright/test';

export default defineConfig({
	testDir: './e2e',
	globalSetup: './e2e/dev-server.ts',
	use: { baseURL: 'http://127.0.0.1:4173', channel: process.env.PLAYWRIGHT_CHANNEL }
});
