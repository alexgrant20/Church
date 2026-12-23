import { createApp } from './app';
import { config } from './config';
import { startJobs } from './jobs';

export type App = ReturnType<typeof createApp>;

if (import.meta.main) {
	createApp().listen({
		hostname: '127.0.0.1',
		port: config.API_PORT,
		// The largest request is a 5 MiB photo plus its form overhead.
		maxRequestBodySize: 6_000_000
	});
	void startJobs();
}
