import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { db } from '$lib/server/db/client';
import { auditLogs, accounts, sessions } from '$lib/server/db/schema';
import { resetDb } from '$lib/server/db/test/reset';
import { expectDbError } from '$lib/server/db/test/expect-db-error';
import { makeAccount, makePerson } from '$lib/server/db/test/factories';
import { findAccountByIdentifier } from './repository';
import { normalizeIdentifier } from './identifier';
import { DeliveryError, type OutgoingMessage } from '$lib/server/modules/messaging/sender';
import * as sender from '$lib/server/modules/messaging/sender';
import * as password from './password';
import { login, resendLoginCode, verifyLogin, validateSessionToken } from './service';

const ip = { ip: '127.0.0.1' };
let sent: OutgoingMessage[];

describe('login', () => {
	beforeEach(async () => {
		await resetDb();
		sent = [];
		vi.spyOn(sender, 'sendMessage').mockImplementation(async (m) => void sent.push(m));
	});
	afterEach(() => vi.restoreAllMocks());

	it('finds an account by email in any letter case', async () => {
		const p = await makePerson();
		await makeAccount(p.id, { email: 'budi@mail.com' });
		expect((await findAccountByIdentifier(normalizeIdentifier('Budi@Mail.com')))?.personId).toBe(
			p.id
		);
	});
	it('gives the same error for an unknown user and an unactivated account', async () => {
		const p = await makePerson();
		await makeAccount(p.id, { email: 'sari@mail.com', passwordHash: null });
		await expect(login({ identifier: 'sari@mail.com', password: 'whatever1' }, ip)).rejects.toThrow(
			'error_invalid_credentials'
		);
		await expect(
			login({ identifier: 'nobody@mail.com', password: 'whatever1' }, ip)
		).rejects.toThrow('error_invalid_credentials');
	});
	it('rejects a suspended account', async () => {
		const p = await makePerson();
		await makeAccount(p.id, { email: 'a@mail.com', status: 'suspended' });
		await expect(
			login({ identifier: 'a@mail.com', password: 'correct-horse' }, ip)
		).rejects.toThrow('error_invalid_credentials');
	});
	it('login sends a code and only the code opens a session', async () => {
		const p = await makePerson();
		await makeAccount(p.id, { email: 'b@mail.com' });
		const { challengeToken } = await login(
			{ identifier: 'b@mail.com', password: 'correct-horse' },
			ip
		);
		expect(await db.select().from(sessions)).toHaveLength(0);
		const code = sent[0].params.code;
		expect(sent[0]).toMatchObject({ channel: 'email', to: 'b@mail.com' });

		const { token } = await verifyLogin({ challengeToken, code }, ip);
		expect((await validateSessionToken(token)).person?.id).toBe(p.id);
		const [account] = await db.select().from(accounts);
		expect(account.lastLoginAt).not.toBeNull();
		const audits = await db.select().from(auditLogs);
		expect(audits).toHaveLength(1);
		expect(audits[0]).toMatchObject({ action: 'auth.login', actorPersonId: p.id });
		expect(audits[0].onBehalfOfPersonId).toBeNull();
		expect(JSON.stringify(audits[0])).not.toContain(code);
	});
	it('unknown identifier gets the same error and locks like a real one', async () => {
		const p = await makePerson();
		await makeAccount(p.id, { email: 'real@mail.com' });
		for (const identifier of ['ghost@mail.com', 'real@mail.com']) {
			for (let i = 0; i < 5; i++)
				await expect(login({ identifier, password: 'wrong-pass1' }, ip)).rejects.toThrow(
					'error_invalid_credentials'
				);
			await expect(login({ identifier, password: 'wrong-pass1' }, ip)).rejects.toThrow(
				'error_try_again_later'
			);
		}
	});
	it('falls back to email when WhatsApp fails', async () => {
		const p = await makePerson();
		await makeAccount(p.id, { email: 'c@mail.com', phone: '+6281234567890' });
		vi.spyOn(sender, 'sendMessage').mockImplementation(async (m) => {
			if (m.channel === 'whatsapp') throw new DeliveryError('down');
			sent.push(m);
		});
		await login({ identifier: 'c@mail.com', password: 'correct-horse' }, ip);
		expect(sent.map((m) => m.channel)).toEqual(['email']);
	});
	it('no working channel says code not sent', async () => {
		const p = await makePerson();
		await makeAccount(p.id, { email: null, phone: '+6281234567891' });
		vi.spyOn(sender, 'sendMessage').mockRejectedValue(new DeliveryError('down'));
		await expect(
			login({ identifier: '+6281234567891', password: 'correct-horse' }, ip)
		).rejects.toThrow('error_code_not_sent');
	});
	it('a suspended account cannot finish a login it started', async () => {
		const p = await makePerson();
		await makeAccount(p.id, { email: 'd@mail.com' });
		const { challengeToken } = await login(
			{ identifier: 'd@mail.com', password: 'correct-horse' },
			ip
		);
		await db.update(accounts).set({ status: 'suspended' });
		await expect(verifyLogin({ challengeToken, code: sent[0].params.code }, ip)).rejects.toThrow(
			'error_invalid_code'
		);
		expect(await db.select().from(sessions)).toHaveLength(0);
	});
	it('verifies a password once even for an unknown identifier', async () => {
		const verify = vi.spyOn(password, 'verifyPassword');
		await expect(
			login({ identifier: 'nobody@mail.com', password: 'whatever1' }, ip)
		).rejects.toThrow('error_invalid_credentials');
		expect(verify).toHaveBeenCalledTimes(1);
	});
	it('a wrong code is refused', async () => {
		const p = await makePerson();
		await makeAccount(p.id, { email: 'e@mail.com' });
		const { challengeToken } = await login(
			{ identifier: 'e@mail.com', password: 'correct-horse' },
			ip
		);
		const code = sent[0].params.code;
		await expect(
			verifyLogin({ challengeToken, code: code === '000000' ? '111111' : '000000' }, ip)
		).rejects.toThrow('error_invalid_code');
	});
	it('resend replaces the challenge and rejects an unknown token', async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		const p = await makePerson();
		await makeAccount(p.id, { email: 'f@mail.com' });
		const first = await login({ identifier: 'f@mail.com', password: 'correct-horse' }, ip);
		vi.advanceTimersByTime(61_000);
		const second = await resendLoginCode(first.challengeToken);
		expect(sent).toHaveLength(2);
		await expect(
			verifyLogin({ challengeToken: first.challengeToken, code: sent[0].params.code }, ip)
		).rejects.toThrow('error_invalid_code');
		const { token } = await verifyLogin(
			{ challengeToken: second.challengeToken, code: sent[1].params.code },
			ip
		);
		expect((await validateSessionToken(token)).person?.id).toBe(p.id);
		await expect(resendLoginCode('unknown-token')).rejects.toThrow('error_invalid_code');
		vi.useRealTimers();
	});
	it('refuses to resend a consumed challenge', async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		const p = await makePerson();
		await makeAccount(p.id, { email: 'g@mail.com' });
		const first = await login({ identifier: 'g@mail.com', password: 'correct-horse' }, ip);
		await verifyLogin({ challengeToken: first.challengeToken, code: sent[0].params.code }, ip);
		vi.advanceTimersByTime(61_000);
		await expect(resendLoginCode(first.challengeToken)).rejects.toThrow('error_invalid_code');
		vi.useRealTimers();
	});
	it('refuses to resend a challenge older than 10 minutes', async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		const p = await makePerson();
		await makeAccount(p.id, { email: 'h@mail.com' });
		const first = await login({ identifier: 'h@mail.com', password: 'correct-horse' }, ip);
		vi.advanceTimersByTime(11 * 60_000);
		await expect(resendLoginCode(first.challengeToken)).rejects.toThrow('error_invalid_code');
		vi.useRealTimers();
	});
	it('counts a too-short password as a failure instead of crashing', async () => {
		const p = await makePerson();
		await makeAccount(p.id, { email: 'i@mail.com' });
		for (let i = 0; i < 5; i++)
			await expect(login({ identifier: 'i@mail.com', password: 'abc' }, ip)).rejects.toThrow(
				'error_invalid_credentials'
			);
		await expect(
			login({ identifier: 'i@mail.com', password: 'correct-horse' }, ip)
		).rejects.toThrow('error_try_again_later');
	});
	it('verifies the password at most 5 times for many parallel attempts', async () => {
		const p = await makePerson();
		await makeAccount(p.id, { email: 'par@mail.com' });
		const verify = vi.spyOn(password, 'verifyPassword');
		const tries = Array.from({ length: 20 }, () =>
			login({ identifier: 'par@mail.com', password: 'wrong-pass-1' }, ip).catch((e) => e.message)
		);
		const errors = await Promise.all(tries);
		expect(verify).toHaveBeenCalledTimes(5);
		expect(errors.filter((e) => e === 'error_try_again_later')).toHaveLength(15);
	});
	it('ends a session once its account is suspended', async () => {
		const p = await makePerson();
		await makeAccount(p.id, { email: 'sus@mail.com' });
		const { challengeToken } = await login(
			{ identifier: 'sus@mail.com', password: 'correct-horse' },
			ip
		);
		const { token } = await verifyLogin({ challengeToken, code: sent[0].params.code }, ip);
		await db.update(accounts).set({ status: 'suspended' });
		expect((await validateSessionToken(token)).person).toBeNull();
	});
	it('rejects an account with neither email nor phone', async () => {
		const p = await makePerson();
		await expectDbError(makeAccount(p.id, { email: null, phone: null }), /check/);
	});
});
