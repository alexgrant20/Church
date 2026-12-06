import { Elysia } from 'elysia';
import { errorPlugin } from './http/error-plugin';
import { authRoutes } from './modules/auth/routes';
import { branchRoutes } from './modules/branch/routes';

export function createApp() {
	return new Elysia({ prefix: '/api' })
		.use(errorPlugin)
		.get('/health', () => ({ ok: true }))
		.use(authRoutes)
		.use(branchRoutes);
}
