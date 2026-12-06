import { Elysia } from 'elysia';

export function createApp() {
	return new Elysia({ prefix: '/api' }).get('/health', () => ({
		ok: true
	}));
}
