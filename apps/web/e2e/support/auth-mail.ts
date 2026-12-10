import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { expect, type APIRequestContext } from '@playwright/test';
import { email, password } from './auth-account';
import { codePattern, createMailbox } from './mailbox';

export async function startAuthApi() {
	const child = spawn('bun', ['--env-file=../../.env.test', 'e2e/support/auth-api.ts'], {
		// TRUST_PROXY lets each public flow name its own client address, so per-IP limits
		// count one family at a time instead of the whole suite.
		env: {
			...process.env,
			NODE_ENV: 'test',
			MAIL_TRANSPORT: 'log',
			TRUST_PROXY: 'true',
			PAYMENT_PROVIDER: 'fake',
			BOOKING_PUBLIC_ORIGIN: 'http://127.0.0.1:4173'
		},
		stdio: ['ignore', 'pipe', 'inherit'],
		windowsHide: true
	});
	const exit = once(child, 'exit');
	const lines = createInterface({ input: child.stdout });
	const mailbox = createMailbox();
	const ready = new Promise<void>((resolve, reject) => {
		lines.on('line', (line) => {
			if (line === 'ready') resolve();
			else mailbox.collect(line);
		});
		void exit.then(() => reject(new Error('The test API could not start')), reject);
	});
	async function close() {
		child.kill();
		await exit;
	}
	await ready;
	return { close, waitForMail: mailbox.waitForMail };
}

export async function readCode(mail: Awaited<ReturnType<typeof startAuthApi>>, to = email) {
	const { text } = await mail.waitForMail({ to, match: codePattern });
	return text.match(codePattern)![1];
}

export async function signIn(
	request: APIRequestContext,
	mail: Awaited<ReturnType<typeof startAuthApi>>,
	recipient = email
) {
	const login = await request.post('/api/auth/login', { data: { email: recipient, password } });
	expect(login.ok()).toBe(true);
	const verify = await request.post('/api/auth/login/verify', {
		data: { code: await readCode(mail, recipient) }
	});
	expect(verify.ok()).toBe(true);
	return (await request.storageState()).cookies;
}
