import { expect, test } from 'bun:test';
import { withTestApp } from '../../db/test-setup';

async function get(path: string) {
	const app = await withTestApp();
	return app.handle(new Request('http://localhost/api/locations/' + path));
}

test('provinces are listed by name for anyone', async () => {
	const response = await get('provinces');
	const provinces = await response.json();
	expect(response.status).toBe(200);
	expect(provinces).toHaveLength(38);
	expect(provinces).toContainEqual({ code: '31', name: 'Daerah Khusus Ibukota Jakarta' });
	expect(provinces[0].name < provinces[1].name).toBe(true);
});

test('cities belong to the province asked for', async () => {
	const cities = await (await get('provinces/31/cities')).json();
	expect(cities.length).toBeGreaterThan(5);
	expect(cities.every((city: { code: string }) => city.code.startsWith('31.'))).toBe(true);
});

test('an unknown province is not found', async () => {
	expect((await get('provinces/99/cities')).status).toBe(404);
});
