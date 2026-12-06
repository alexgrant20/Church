import { createApp } from './app';
import { config } from './config';
import { startJobs } from './jobs';

export type App = ReturnType<typeof createApp>;

if (import.meta.main) {
	createApp().listen(config.API_PORT);
	void startJobs();
}
