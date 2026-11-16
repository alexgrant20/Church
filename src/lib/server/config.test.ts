import { beforeEach, describe, expect, it, vi } from 'vitest';

const key = Buffer.alloc(32, 1).toString('base64');
const base = {
	DATABASE_URL: 'postgres://u:p@localhost:5432/db',
	NIK_ENCRYPTION_KEY: key,
	HMAC_KEY: key
};

async function load(extra: Record<string, string>) {
	vi.resetModules();
	vi.doMock('$env/dynamic/private', () => ({ env: { ...base, ...extra } }));
	return import('./config');
}

describe('config', () => {
	beforeEach(() => vi.spyOn(console, 'error').mockImplementation(() => {}));

	it('rejects the log transport in production', async () => {
		await expect(load({ NODE_ENV: 'production', MESSAGE_TRANSPORT: 'log' })).rejects.toThrow(
			'Invalid environment configuration'
		);
	});

	it('allows the log transport outside production', async () => {
		const { config } = await load({ NODE_ENV: 'development' });
		expect(config.MESSAGE_TRANSPORT).toBe('log');
	});

	// A deploy that forgot NODE_ENV would otherwise print OTP codes and send plain-HTTP cookies.
	it('refuses a public ORIGIN outside production', async () => {
		await expect(load({ ORIGIN: 'https://app.grii.org' })).rejects.toThrow(
			'Invalid environment configuration'
		);
	});

	it('sets secure cookies from the ORIGIN scheme', async () => {
		expect((await load({})).secureCookies).toBe(false);
		const live = {
			NODE_ENV: 'production',
			ORIGIN: 'https://app.grii.org',
			MESSAGE_TRANSPORT: 'live',
			WHATSAPP_ACCESS_TOKEN: 'x',
			WHATSAPP_PHONE_NUMBER_ID: 'x',
			SMTP_HOST: 'x',
			SMTP_USER: 'x',
			SMTP_PASSWORD: 'x',
			SMTP_FROM: 'x'
		};
		expect((await load(live)).secureCookies).toBe(true);
	});
});
