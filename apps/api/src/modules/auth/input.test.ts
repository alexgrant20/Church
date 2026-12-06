import { expect, test } from 'bun:test';
import { loginInput, verifyCodeInput } from '@grii/shared';

test('login normalizes the email and preserves the password exactly as typed', () => {
	const password = '  Case Matters  ';
	expect(loginInput.parse({ email: ' Budi@Mail.COM ', password })).toEqual({
		email: 'budi@mail.com',
		password
	});
});

test('missing credentials give the browser translatable message keys', () => {
	const login = loginInput.safeParse({});
	expect(login.error?.issues.map(({ path, message }) => [path, message])).toEqual([
		[['email'], 'error_email_invalid'],
		[['password'], 'error_required']
	]);
	const verify = verifyCodeInput.safeParse({});
	expect(verify.error?.issues[0].message).toBe('error_code_invalid');
});
