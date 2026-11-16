import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { db } from '$lib/server/db/client';
import { auditLogs, accounts, otpCodes } from '$lib/server/db/schema';
import { eq } from 'drizzle-orm';
import { resetDb } from '$lib/server/db/test/reset';
import { makeAccount, makePerson } from '$lib/server/db/test/factories';
import type { OutgoingMessage } from '$lib/server/modules/messaging/sender';
import * as sender from '$lib/server/modules/messaging/sender';
import { login } from './service';
import { startActivation, completeActivation } from './activation';

let sent: OutgoingMessage[];
const ip = { ip: '10.1.1.1' };

describe('account activation', () => {
	beforeEach(async () => {
		await resetDb();
		sent = [];
		vi.spyOn(sender, 'sendMessage').mockImplementation(async (m) => void sent.push(m));
	});
	afterEach(() => vi.restoreAllMocks());

	async function unactivated(email = 'sari@mail.com') {
		const p = await makePerson();
		await makeAccount(p.id, { email, passwordHash: null, activatedAt: null });
		return p;
	}

	it('activates an unactivated account', async () => {
		await unactivated();
		const { challengeToken } = await startActivation({ identifier: 'sari@mail.com' }, ip);
		await completeActivation({
			challengeToken,
			code: sent[0].params.code,
			password: 'new-password-1'
		});
		const res = await login(
			{ identifier: 'sari@mail.com', password: 'new-password-1' },
			{ ip: '' }
		);
		expect(res.challengeToken).toEqual(expect.any(String));
	});

	it('answers the same and sends nothing for ineligible identifiers', async () => {
		const active = await makePerson();
		await makeAccount(active.id, { email: 'active@mail.com' });
		const susp = await makePerson();
		await makeAccount(susp.id, {
			email: 'susp@mail.com',
			passwordHash: null,
			activatedAt: null,
			status: 'suspended'
		});
		for (const identifier of ['nobody@mail.com', 'active@mail.com', 'susp@mail.com']) {
			expect(await startActivation({ identifier }, ip)).toEqual({
				challengeToken: expect.any(String)
			});
		}
		expect(sent).toHaveLength(0);
		expect(await db.select().from(otpCodes)).toHaveLength(0);
	});

	it('answers an empty identifier like any other and stores nothing', async () => {
		expect(await startActivation({ identifier: '' }, ip)).toEqual({
			challengeToken: expect.any(String)
		});
		expect(await startActivation({}, ip)).toEqual({ challengeToken: expect.any(String) });
		expect(sent).toHaveLength(0);
		expect(await db.select().from(otpCodes)).toHaveLength(0);
	});

	it('writes no audit row when the account was activated between recheck and update', async () => {
		const p = await unactivated();
		const { challengeToken } = await startActivation({ identifier: 'sari@mail.com' }, ip);
		const repo = await import('./repository');
		const real = repo.findActivatableByPersonId;
		vi.spyOn(repo, 'findActivatableByPersonId').mockImplementation(async (id) => {
			const found = await real(id);
			await db.update(accounts).set({ activatedAt: new Date() }).where(eq(accounts.personId, p.id));
			return found;
		});
		await expect(
			completeActivation({ challengeToken, code: sent[0].params.code, password: 'new-password-1' })
		).rejects.toThrow('error_invalid_code');
		expect(await db.select().from(auditLogs)).toHaveLength(0);
	});

	it('cannot complete with a token that was never backed by a code', async () => {
		const { challengeToken } = await startActivation({ identifier: 'nobody@mail.com' }, ip);
		await expect(
			completeActivation({ challengeToken, code: '123456', password: 'new-password-1' })
		).rejects.toThrow('error_invalid_code');
	});

	it('refuses when the account was suspended after the code was sent', async () => {
		const p = await unactivated();
		const { challengeToken } = await startActivation({ identifier: 'sari@mail.com' }, ip);
		await db.update(accounts).set({ status: 'suspended' }).where(eq(accounts.personId, p.id));
		await expect(
			completeActivation({
				challengeToken,
				code: sent[0].params.code,
				password: 'new-password-1'
			})
		).rejects.toThrow('error_invalid_code');
	});

	it('replies even when delivery never settles', async () => {
		await unactivated();
		vi.spyOn(sender, 'sendMessage').mockImplementation(() => new Promise<void>(() => {}));
		const reply = await Promise.race([
			startActivation({ identifier: 'sari@mail.com' }, ip),
			new Promise((r) => setTimeout(() => r('timeout'), 2000))
		]);
		expect(reply).toEqual({ challengeToken: expect.any(String) });
	});

	it('stops sending codes to one IP after 10 starts an hour, with the same reply', async () => {
		const accountsMade = [];
		for (let i = 0; i < 11; i++) {
			await unactivated(`p${i}@mail.com`);
			accountsMade.push(`p${i}@mail.com`);
		}
		for (const identifier of accountsMade) {
			expect(await startActivation({ identifier }, ip)).toEqual({
				challengeToken: expect.any(String)
			});
		}
		expect(sent).toHaveLength(10);
		await startActivation({ identifier: 'p10@mail.com' }, { ip: '10.1.1.2' });
		expect(sent).toHaveLength(11);
	});

	it('allows at most 5 activation codes a day for one account', async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
		await unactivated();
		for (let i = 0; i < 7; i++) {
			await startActivation({ identifier: 'sari@mail.com' }, { ip: `10.2.0.${i}` });
			vi.setSystemTime(Date.now() + 30 * 60_000);
		}
		vi.useRealTimers();
		expect(sent).toHaveLength(5);
	});

	it('writes one audit row without the password hash', async () => {
		const p = await unactivated();
		const { challengeToken } = await startActivation({ identifier: 'sari@mail.com' }, ip);
		await completeActivation({
			challengeToken,
			code: sent[0].params.code,
			password: 'new-password-1'
		});
		const audits = await db.select().from(auditLogs);
		expect(audits).toHaveLength(1);
		expect(audits[0]).toMatchObject({
			action: 'account.activated',
			entityId: p.id,
			diff: { activated: { before: false, after: true } }
		});
		const [account] = await db.select().from(accounts);
		expect(JSON.stringify(audits[0])).not.toContain(account.passwordHash!);
	});
});
