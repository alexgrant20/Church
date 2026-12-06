import type { FullConfig } from '@playwright/test';
import { createServer } from 'vite';

export default async function startDevServer(config: FullConfig) {
	const url = new URL(config.projects[0].use.baseURL!);
	const server = await createServer({
		server: { host: url.hostname, port: Number(url.port), strictPort: true }
	});
	await server.listen();
	return () => server.close();
}
