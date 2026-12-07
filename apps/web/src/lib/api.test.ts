import '../../test/setup';
import { beforeEach, expect, mock, test } from 'bun:test';

const goto = mock(async () => {});
const clear = mock(() => {});
const toastError = mock(() => {});
mock.module('$app/navigation', () => ({ goto }));
mock.module('$app/paths', () => ({ resolve: (path: string) => path }));
mock.module('./session.svelte', () => ({ session: { clear } }));
mock.module('./components/ui/sonner', () => ({ toast: { error: toastError } }));
mock.module('./paraglide/messages.js', () => ({ m: { error_signed_out: () => 'Signed out' } }));

const { ApiError, call } = await import('./api');
const rejected = (status: number, value: unknown) =>
	Promise.resolve({ data: null, error: { value }, status });

beforeEach(() => {
	history.replaceState(null, '', '/people');
	mock.clearAllMocks();
});

test('a protected request that returns 401 clears the actor and redirects with feedback', async () => {
	await expect(call(rejected(401, { code: 'error_signed_out' }))).rejects.toBeInstanceOf(ApiError);
	expect(clear).toHaveBeenCalledTimes(1);
	expect(toastError).toHaveBeenCalledWith('Signed out');
	expect(goto).toHaveBeenCalledWith('/login');
});

test.each(['/login', '/login/verify', '/password', '/password/verify'])(
	'a 401 on %s remains a form error',
	async (path) => {
		history.replaceState(null, '', path);
		await expect(call(rejected(401, { code: 'error_code_invalid' }))).rejects.toMatchObject({
			status: 401,
			code: 'error_code_invalid'
		});
		expect(clear).not.toHaveBeenCalled();
		expect(goto).not.toHaveBeenCalled();
		expect(toastError).not.toHaveBeenCalled();
	}
);

test('validation errors preserve field message keys from the Treaty error body', async () => {
	const fields = { email: 'error_email_invalid' };
	await expect(call(rejected(400, { code: 'error_invalid', fields }))).rejects.toMatchObject({
		status: 400,
		code: 'error_invalid',
		fields
	});
});
