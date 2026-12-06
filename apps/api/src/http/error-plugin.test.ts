import { expect, spyOn, test } from 'bun:test';
import { DrizzleQueryError } from 'drizzle-orm/errors';
import { z } from 'zod';
import { createApp } from '../app';
import {
	ConflictError,
	ForbiddenError,
	NotFoundError,
	TooManyRequestsError,
	UnauthorizedError,
	ValidationError
} from '../errors';

function request(handler: () => unknown) {
	return createApp().get('/test', handler).handle(new Request('http://localhost/api/test'));
}

test.each([
	[new NotFoundError(), 404, { code: 'error_not_found' }],
	[new ForbiddenError(), 403, { code: 'error_forbidden' }],
	[
		new ValidationError({ name: 'error_required' }),
		400,
		{ code: 'error_invalid', fields: { name: 'error_required' } }
	],
	[new ConflictError(), 409, { code: 'error_conflict' }],
	[new UnauthorizedError('error_signed_out'), 401, { code: 'error_signed_out' }],
	[new TooManyRequestsError(), 429, { code: 'error_try_again_later' }]
] as const)('maps %p to HTTP %i', async (error, status, body) => {
	const response = await request(() => {
		throw error;
	});
	expect(response.status).toBe(status);
	expect(await response.json()).toEqual(body);
});

test('returns the first Zod message key for each field path', async () => {
	const name = z.string().min(1, 'error_required').min(2, 'error_too_short');
	const schema = z.object({ name, people: z.array(z.object({ name })) });
	const response = await request(() => schema.parse({ name: '', people: [{ name: '' }] }));
	expect(response.status).toBe(400);
	expect(await response.json()).toEqual({
		code: 'error_invalid',
		fields: { name: 'error_required', 'people.0.name': 'error_required' }
	});
});

test('returns 400 for malformed JSON without logging an unexpected error', async () => {
	using log = spyOn(console, 'error').mockImplementation(() => {});
	const app = createApp().post('/test', ({ body }) => body);
	const response = await app.handle(
		new Request('http://localhost/api/test', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: '{'
		})
	);
	expect(response.status).toBe(400);
	expect(await response.json()).toEqual({ code: 'error_invalid' });
	expect(log).not.toHaveBeenCalled();
});

test('logs unexpected errors and returns only the public error code', async () => {
	const error = new Error('boom');
	using log = spyOn(console, 'error').mockImplementation(() => {});
	const response = await request(() => {
		throw error;
	});
	expect(response.status).toBe(500);
	expect(await response.json()).toEqual({ code: 'error_unexpected' });
	expect(log).toHaveBeenCalledWith({ name: error.name, message: 'boom', stack: error.stack });
});

test.each([
	new DrizzleQueryError('select $1', ['secret'], new Error('driver cause')),
	new Error('Failed query: select $1 params: secret')
])('omits query parameters from the logged message and stack', async (error) => {
	using log = spyOn(console, 'error').mockImplementation(() => {});
	const response = await request(() => {
		throw error;
	});
	expect(response.status).toBe(500);
	expect(log).toHaveBeenCalledWith({
		name: error.name,
		message: 'Failed query: select $1',
		stack: expect.stringContaining('error-plugin.test.ts:')
	});
	expect(Bun.inspect(log.mock.calls)).not.toContain('secret');
});
