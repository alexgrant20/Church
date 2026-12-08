import { provinceCodeParams } from '@grii/shared';
import { Elysia } from 'elysia';
import { listCities, listProvinces } from './service';

export const locationRoutes = new Elysia({ prefix: '/locations' })
	.get('/provinces', () => listProvinces())
	.get('/provinces/:code/cities', ({ params }) => listCities(params.code), {
		params: provinceCodeParams
	});
