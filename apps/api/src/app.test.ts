import { expect, test } from 'bun:test';
import { createApp } from './app';

test('GET /api/health returns the health status', async () => {
	const response = await createApp().handle(new Request('http://localhost/api/health'));

	expect(response.status).toBe(200);
	expect(await response.json()).toEqual({ ok: true });
});
