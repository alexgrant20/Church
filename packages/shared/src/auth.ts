import { z } from 'zod';

export function normalizeEmail(raw: string): string {
	return raw.trim().toLowerCase();
}

export const loginInput = z.object(
	{
		email: z
			.string('error_email_invalid')
			.transform(normalizeEmail)
			.pipe(z.email('error_email_invalid').max(255, 'error_email_invalid')),
		password: z.string('error_required').min(1, 'error_required')
	},
	'error_invalid'
);

export const verifyCodeInput = z.object(
	{
		code: z.string('error_code_invalid').regex(/^\d{6}$/, 'error_code_invalid')
	},
	'error_invalid'
);

export const passwordRequestInput = loginInput.pick({ email: true });
export const passwordSetInput = verifyCodeInput.extend({
	password: z.string('error_password_short').min(10, 'error_password_short')
});
