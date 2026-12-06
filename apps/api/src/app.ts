import { Elysia } from 'elysia';
import { errorPlugin } from './http/error-plugin';

export function createApp() {
	return new Elysia({ prefix: '/api' }).use(errorPlugin).get('/health', () => ({
		ok: true
	}));
}
