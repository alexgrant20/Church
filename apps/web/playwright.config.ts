import { defineConfig } from '@playwright/test';

export default defineConfig({
	testDir: './e2e/specs',
	// The authenticated suites reset the same test database and listen on the same API port.
	workers: 1,
	// One retry in CI reports a rare cold-start failure as flaky, with its trace, instead of failing the build.
	retries: process.env.CI ? 1 : 0,
	globalSetup: './e2e/support/dev-server.ts',
	use: {
		baseURL: 'http://127.0.0.1:4173',
		channel: process.env.PLAYWRIGHT_CHANNEL,
		trace: 'on-first-retry'
	}
});
