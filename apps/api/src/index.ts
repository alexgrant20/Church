import { createApp } from './app';

export type App = ReturnType<typeof createApp>;

if (import.meta.main) {
	createApp().listen(Number(Bun.env.API_PORT ?? 3000));
}
