import { expect, test } from 'bun:test';
import { parseConfig } from './config';

const env = {
	DATABASE_URL: 'postgres://localhost/churchapp_dev',
	HMAC_KEY: Buffer.alloc(32).toString('base64'),
	IDENTITY_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'),
	IDENTITY_HASH_KEY: Buffer.alloc(32, 2).toString('base64'),
	SECRETS_ENCRYPTION_KEY: Buffer.alloc(32, 3).toString('base64')
};

test.each(['IDENTITY_ENCRYPTION_KEY', 'IDENTITY_HASH_KEY', 'SECRETS_ENCRYPTION_KEY'])(
	'%s requires exactly 32 base64-encoded bytes',
	(field) => {
		for (const value of [undefined, Buffer.alloc(16).toString('base64'), '!'.repeat(44)]) {
			expect(() => parseConfig({ ...env, [field]: value })).toThrow(new RegExp(field));
		}
	}
);

test('development defaults to port 3000, five login attempts, per-IP limits and log mail', () => {
	const config = parseConfig(env);
	expect(config).toMatchObject({
		API_PORT: 3000,
		LOGIN_MAX_FAILED_ATTEMPTS: 5,
		IP_CODES_PER_HOUR: 60,
		IP_SUBMITS_PER_HOUR: 30,
		IP_LOGINS_PER_MINUTE: 60,
		MAIL_TRANSPORT: 'log'
	});
	expect(Object.isFrozen(config)).toBe(true);
});

test.each([Buffer.alloc(31).toString('base64'), '!'.repeat(44)])(
	'rejects an invalid HMAC key',
	(HMAC_KEY) => {
		expect(() => parseConfig({ ...env, HMAC_KEY })).toThrow(/HMAC_KEY/);
	}
);

test('production requires SMTP', () => {
	expect(() => parseConfig({ ...env, NODE_ENV: 'production', MAIL_TRANSPORT: 'log' })).toThrow(
		/MAIL_TRANSPORT/
	);
});

const smtp = {
	...env,
	NODE_ENV: 'production',
	BOOKING_PUBLIC_ORIGIN: 'https://bookings.example.org',
	MAIL_TRANSPORT: 'smtp',
	SMTP_HOST: 'smtp.example.org',
	SMTP_PORT: '587',
	SMTP_USER: 'mailer',
	SMTP_PASSWORD: 'test-password',
	MAIL_FROM: 'staff@example.org'
};

test('production requires an explicit booking public origin', () => {
	expect(() => parseConfig({ ...smtp, BOOKING_PUBLIC_ORIGIN: undefined })).toThrow(
		/BOOKING_PUBLIC_ORIGIN/
	);
});

test('production booking callbacks must use HTTPS', () => {
	expect(() =>
		parseConfig({ ...smtp, BOOKING_PUBLIC_ORIGIN: 'http://bookings.example.org' })
	).toThrow(/BOOKING_PUBLIC_ORIGIN/);
});

test('accepts complete production mail settings', () => {
	expect(parseConfig(smtp)).toMatchObject({ MAIL_TRANSPORT: 'smtp', SMTP_PORT: 587 });
});

test.each(['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASSWORD', 'MAIL_FROM'])(
	'SMTP requires %s',
	(field) => {
		expect(() => parseConfig({ ...smtp, [field]: '' })).toThrow(new RegExp(field));
	}
);

test('production trusts the proxy unless told otherwise; development does not', () => {
	const smtp = {
		BOOKING_PUBLIC_ORIGIN: 'https://bookings.example.org',
		MAIL_TRANSPORT: 'smtp',
		SMTP_HOST: 'smtp.example.test',
		SMTP_PORT: '587',
		SMTP_USER: 'user',
		SMTP_PASSWORD: 'secret',
		MAIL_FROM: 'church@example.test'
	};
	expect(parseConfig({ ...env, ...smtp, NODE_ENV: 'production' }).TRUST_PROXY).toBe(true);
	expect(
		parseConfig({ ...env, ...smtp, NODE_ENV: 'production', TRUST_PROXY: 'false' }).TRUST_PROXY
	).toBe(false);
	expect(parseConfig(env).TRUST_PROXY).toBe(false);
});
