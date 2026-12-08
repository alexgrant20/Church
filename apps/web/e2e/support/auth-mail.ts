import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { expect, type APIRequestContext } from '@playwright/test';
import { email, password } from './auth-account';

export async function startAuthApi() {
	const child = spawn('bun', ['--env-file=../../.env.test', 'e2e/support/auth-api.ts'], {
		// TRUST_PROXY lets each public flow name its own client address, so per-IP limits
		// count one family at a time instead of the whole suite.
		env: { ...process.env, NODE_ENV: 'test', MAIL_TRANSPORT: 'log', TRUST_PROXY: 'true' },
		stdio: ['ignore', 'pipe', 'inherit'],
		windowsHide: true
	});
	const exit = once(child, 'exit');
	const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
	async function close() {
		child.kill();
		await exit;
	}
	if ((await lines.next()).value !== 'ready') {
		await close();
		throw new Error('The test API could not start');
	}
	return {
		close,
		async code(recipient = email) {
			const { value, done } = await lines.next();
			if (done) throw new Error('The test API stopped before sending mail');
			const mail = JSON.parse(value);
			const code = mail.text.match(/\b\d{6}\b/)?.[0];
			if (mail.to !== recipient || !code) throw new Error('Expected a code for the test account');
			return code as string;
		}
	};
}

export async function signIn(
	request: APIRequestContext,
	mail: Awaited<ReturnType<typeof startAuthApi>>,
	recipient = email
) {
	const login = await request.post('/api/auth/login', { data: { email: recipient, password } });
	expect(login.ok()).toBe(true);
	const verify = await request.post('/api/auth/login/verify', {
		data: { code: await mail.code(recipient) }
	});
	expect(verify.ok()).toBe(true);
	return (await request.storageState()).cookies;
}
