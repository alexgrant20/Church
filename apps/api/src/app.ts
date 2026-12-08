import { Elysia } from 'elysia';
import { errorPlugin } from './http/error-plugin';
import { authRoutes } from './modules/auth/routes';
import { branchRoutes } from './modules/branch/routes';
import { locationRoutes } from './modules/location/routes';
import { personRoutes } from './modules/person/routes';
import { registerRoutes } from './modules/registration/public-routes';
import { registrationRoutes } from './modules/registration/routes';
import { staffRoutes } from './modules/staff/routes';

export function createApp() {
	return new Elysia({ prefix: '/api' })
		.use(errorPlugin)
		.get('/health', () => ({ ok: true }))
		.use(authRoutes)
		.use(branchRoutes)
		.use(locationRoutes)
		.use(personRoutes)
		.use(registerRoutes)
		.use(registrationRoutes)
		.use(staffRoutes);
}
