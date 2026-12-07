import { beforeEach, expect, spyOn, test } from 'bun:test';
import { db } from '../../../db/client';
import { accounts, auditLogs, otpCodes, roleAssignments, sessions } from '../../../db/schema';
import { resetDb } from '../../../db/test-setup';
import * as audit from '../../audit/record';
import * as mail from '../../mail/send';
import { createSession } from '../session/session';
import { beginLogin, email, request, responseCookie, seedStaff } from '../test-fixtures';

const password = '  new staff password  ';
beforeEach(resetDb);

async function accepted(response: Response) {
	expect(response.status).toBe(202);
	expect(await response.json()).toEqual({});
	const { header, cookie } = responseCookie(response, 'grii_challenge');
	expect(cookie).toMatch(/^grii_challenge=[\w-]{43}$/);
	expect(header).toMatch(/HttpOnly/i);
	expect(header).toMatch(/SameSite=Lax/i);
	expect(header).toMatch(/Max-Age=600/i);
	return cookie;
}

async function beginPassword() {
	using sent = spyOn(mail, 'sendMail').mockResolvedValue();
	const cookie = await accepted(await request('password', { email: ' Budi@Mail.COM ' }));
	const message = sent.mock.calls[0];
	const code = message?.[2].match(/\b\d{6}\b/)?.[0];
	if (!code || message[0] !== email)
		throw new Error('Expected a password code for the staff email');
	return { cookie, code };
}

test('a second request within two minutes sends no mail and still sets a challenge', async () => {
	await seedStaff();
	using sent = spyOn(mail, 'sendMail').mockResolvedValue();
	const first = await accepted(await request('password', { email }));
	const second = await accepted(await request('password', { email }));
	expect(second).not.toBe(first);
	expect(sent).toHaveBeenCalledTimes(1);
	expect(await db.$count(otpCodes)).toBe(1);
});

test('unknown, suspended and roleless accounts receive the same reply without mail', async () => {
	await seedStaff();
	using sent = spyOn(mail, 'sendMail').mockResolvedValue();
	await accepted(await request('password', { email: 'missing@mail.com' }));
	await db.update(accounts).set({ status: 'suspended' });
	await accepted(await request('password', { email }));
	await db.update(accounts).set({ status: 'active' });
	await db.update(roleAssignments).set({ deletedAt: new Date() });
	await accepted(await request('password', { email }));
	expect(sent).not.toHaveBeenCalled();
	expect(await db.$count(otpCodes)).toBe(0);
});

test('password request returns the issued challenge before delivery settles and logs failures safely', async () => {
	await seedStaff();
	using log = spyOn(console, 'error').mockImplementation(() => {});
	const pending = Promise.withResolvers<void>();
	using delivery = spyOn(mail, 'sendMail').mockReturnValue(pending.promise);
	const cookie = await accepted(await request('password', { email }));
	pending.reject(new Error('SMTP quoted private text'));
	await pending.promise.catch(() => {});
	expect(delivery).toHaveBeenCalledTimes(1);
	expect(log.mock.calls).toEqual([['Password code delivery failed']]);
	const code = delivery.mock.calls[0][2].match(/\b\d{6}\b/)?.[0];
	expect((await request('password/verify', { code, password }, cookie)).status).toBe(200);
});

test('login and password verification reject codes issued for the other purpose', async () => {
	await seedStaff();
	const login = await beginLogin();
	const reset = await beginPassword();
	const responses = [
		await request('password/verify', { code: login.code, password }, login.cookie),
		await request('login/verify', { code: reset.code }, reset.cookie)
	];
	for (const response of responses) {
		expect(response.status).toBe(401);
		expect(await response.json()).toEqual({ code: 'error_code_invalid' });
	}
});

test.each(['setup', 'reset'])(
	'%s changes the password, revokes sessions and records one audit',
	async (kind) => {
		const { personId } = await seedStaff();
		if (kind === 'setup')
			await db.update(accounts).set({ passwordHash: null, passwordSetAt: null });
		await db.transaction(async (tx) => {
			await createSession(tx, personId);
			await createSession(tx, personId);
		});
		const { cookie, code } = await beginPassword();
		const response = await request('password/verify', { code, password }, cookie);
		expect(response.status).toBe(200);
		expect(responseCookie(response, 'grii_challenge').header).toMatch(/Max-Age=0/i);
		expect((await request('password/verify', { code, password }, cookie)).status).toBe(401);
		const [account] = await db
			.select({ hash: accounts.passwordHash, at: accounts.passwordSetAt })
			.from(accounts);
		expect(await Bun.password.verify(password, account.hash!)).toBe(true);
		expect(account.at).toBeInstanceOf(Date);
		expect(await db.$count(sessions)).toBe(0);
		const rows = await db
			.select({
				action: auditLogs.action,
				actor: auditLogs.actorPersonId,
				entityType: auditLogs.entityType,
				entityId: auditLogs.entityId,
				diff: auditLogs.diff
			})
			.from(auditLogs);
		expect(rows).toEqual([
			{
				action: 'account.password_set',
				actor: personId,
				entityType: 'account',
				entityId: personId,
				diff: {}
			}
		]);
	}
);

test('a short password yields a field error without consuming the code', async () => {
	await seedStaff();
	const { cookie, code } = await beginPassword();
	const response = await request('password/verify', { code, password: 'too short' }, cookie);
	expect(response.status).toBe(400);
	expect(await response.json()).toEqual({
		code: 'error_invalid',
		fields: { password: 'error_password_short' }
	});
	expect((await request('password/verify', { code, password }, cookie)).status).toBe(200);
});

test('password verification commits wrong attempts and requires a still-eligible account', async () => {
	await seedStaff();
	const { cookie, code } = await beginPassword();
	const wrongCode = code === '000000' ? '000001' : '000000';
	expect((await request('password/verify', { code: wrongCode, password }, cookie)).status).toBe(
		401
	);
	expect(await db.select({ attempts: otpCodes.attempts }).from(otpCodes)).toEqual([
		{ attempts: 1 }
	]);
	await db.update(accounts).set({ status: 'suspended' });
	const response = await request('password/verify', { code, password }, cookie);
	expect(response.status).toBe(401);
	expect(await response.json()).toEqual({ code: 'error_code_invalid' });
	expect(await db.$count(auditLogs)).toBe(0);
});

test('audit failure rolls back the password, session revocation and code consumption', async () => {
	const { personId } = await seedStaff();
	await db.transaction((tx) => createSession(tx, personId));
	const { cookie, code } = await beginPassword();
	const before = await db.select().from(accounts);
	using log = spyOn(console, 'error').mockImplementation(() => {});
	using failedAudit = spyOn(audit, 'recordAudit').mockRejectedValueOnce(
		new Error('Audit unavailable')
	);
	expect((await request('password/verify', { code, password }, cookie)).status).toBe(500);
	expect(failedAudit).toHaveBeenCalledTimes(1);
	const logged = Bun.inspect(log.mock.calls);
	expect(logged).not.toContain(code);
	expect(logged).not.toContain(password);
	expect(logged).not.toContain(cookie.slice('grii_challenge='.length));
	expect(await db.select().from(accounts)).toEqual(before);
	expect(await db.$count(sessions)).toBe(1);
	expect(await db.$count(auditLogs)).toBe(0);
	expect((await request('password/verify', { code, password }, cookie)).status).toBe(200);
});
