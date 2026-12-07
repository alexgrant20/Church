import type { FullConfig } from '@playwright/test';
import { createServer } from 'vite';
import { apiPort } from './auth-account';

export default async function startDevServer(config: FullConfig) {
	const url = new URL(config.projects[0].use.baseURL!);
	const server = await createServer({
		cacheDir: 'node_modules/.vite-e2e',
		server: {
			host: url.hostname,
			port: Number(url.port),
			strictPort: true,
			warmup: { clientFiles: ['./src/routes/**/*.svelte'] },
			proxy: { '/api': `http://127.0.0.1:${apiPort}` }
		}
	});
	await server.listen();
	// Lazy route dependencies must finish optimizing before a reload can interrupt a form.
	await server.environments.client.waitForRequestsIdle();
	return () => server.close();
}
