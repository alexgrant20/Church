import { createApp } from './app';
import { config } from './config';

export type App = ReturnType<typeof createApp>;

if (import.meta.main) {
	createApp().listen(config.API_PORT);
}
