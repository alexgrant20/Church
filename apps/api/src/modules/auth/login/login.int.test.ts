import { beforeEach, expect, spyOn, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import { db } from '../../../db/client';
import {
	accounts,
	auditLogs,
	otpCodes,
	people,
	roleAssignments,
	sessions
} from '../../../db/schema';
import { resetDb } from '../../../db/test-setup';
import * as audit from '../../audit/record';
import * as mail from '../../mail/send';
import { beginLogin, email, password, request, responseCookie, seedStaff } from '../test-fixtures';

beforeEach(resetDb);

test('me and logout require a session', async () => {
	for (const response of [await request('me'), await request('logout', {})]) {
		expect(response.status).toBe(401);
		expect(await response.json()).toEqual({ code: 'error_signed_out' });
	}
});

test('unknown email, wrong password and ineligible accounts give the same response', async () => {
	const { personId } = await seedStaff();
	const responses = [
		await request('login', { email: 'missing@mail.com', password }),
		await request('login', { email, password: 'incorrect password' })
	];
	await db.update(accounts).set({ status: 'suspended' }).where(eq(accounts.personId, personId));
	responses.push(await request('login', { email, password }));
	await db
		.update(accounts)
		.set({ status: 'active', passwordHash: null })
		.where(eq(accounts.personId, personId));
	responses.push(await request('login', { email, password }));
	for (const response of responses) {
		expect(response.status).toBe(401);
		expect(await response.json()).toEqual({ code: 'error_invalid_credentials' });
		expect(response.headers.has('set-cookie')).toBe(false);
	}
	expect(await db.$count(auditLogs)).toBe(0);
});

test('a removed person cannot log in, while someone with no live role can', async () => {
	const { personId } = await seedStaff();
	await db.update(people).set({ deletedAt: new Date() }).where(eq(people.id, personId));
	expect((await request('login', { email, password })).status).toBe(401);
	await db.update(people).set({ deletedAt: null }).where(eq(people.id, personId));
	await db
		.update(roleAssignments)
		.set({ deletedAt: new Date() })
		.where(eq(roleAssignments.personId, personId));
	using sent = spyOn(mail, 'sendMail').mockResolvedValue();
	expect((await request('login', { email, password })).status).toBe(200);
	expect(sent).toHaveBeenCalledTimes(1);
});

test('verify sets an opaque session cookie, records the login, and logout revokes it', async () => {
	const { personId, branchId } = await seedStaff();
	const challenge = await beginLogin();
	expect(challenge.header).toMatch(/HttpOnly/i);
	expect(challenge.header).toMatch(/SameSite=Lax/i);
	expect(challenge.header).toMatch(/Max-Age=600/i);
	expect(await challenge.response.json()).toEqual({});
	const response = await request('login/verify', { code: challenge.code }, challenge.cookie);
	expect(response.status).toBe(200);
	expect(await response.json()).toEqual({});
	const session = responseCookie(response, 'grii_session');
	expect(session.header).toMatch(/HttpOnly/i);
	expect(session.header).toMatch(/SameSite=Lax/i);
	expect(session.header).toMatch(/Max-Age=43200/i);
	expect(session.header).toMatch(/Path=\//i);
	expect(session.cookie).toMatch(/^grii_session=[\w-]{43}$/);
	expect(responseCookie(response, 'grii_challenge').header).toMatch(/Max-Age=0/i);
	const me = await request('me', undefined, session.cookie);
	expect(await me.json()).toEqual({
		personId,
		fullName: 'Budi',
		homeBranchCode: 'JKT',
		homeBranchName: 'Central',
		locale: null,
		roles: [
			{ role: 'branch_admin', branchId, branchName: 'Central', branchTimezone: 'Asia/Jakarta' }
		]
	});
	const [account] = await db.select({ at: accounts.lastLoginAt }).from(accounts);
	expect(account.at).toBeInstanceOf(Date);
	const audit = await db
		.select({ action: auditLogs.action, actor: auditLogs.actorPersonId, diff: auditLogs.diff })
		.from(auditLogs);
	expect(audit).toEqual([{ action: 'auth.login', actor: personId, diff: {} }]);
	const out = await request('logout', {}, session.cookie);
	expect(out.ok).toBe(true);
	expect(responseCookie(out, 'grii_session').header).toMatch(/Max-Age=0/i);
	expect((await request('me', undefined, session.cookie)).status).toBe(401);
});

test('a challenge requires a live account at verification too', async () => {
	const { personId } = await seedStaff();
	const { code, cookie } = await beginLogin();
	await db.update(people).set({ deletedAt: new Date() }).where(eq(people.id, personId));
	expect((await request('login/verify', { code }, cookie)).status).toBe(401);
	expect(await db.$count(sessions)).toBe(0);
	expect(await db.$count(auditLogs)).toBe(0);
});

test('five wrong OTP submissions survive rejected HTTP requests and exhaust the code', async () => {
	await seedStaff();
	const { code, cookie } = await beginLogin();
	const wrongCode = code === '000000' ? '000001' : '000000';
	const attempts = await Promise.all(
		Array.from({ length: 5 }, () => request('login/verify', { code: wrongCode }, cookie))
	);
	for (const attempt of attempts) expect(attempt.status).toBe(401);
	const response = await request('login/verify', { code }, cookie);
	expect(response.status).toBe(401);
	expect(await response.json()).toEqual({ code: 'error_code_invalid' });
	expect(await db.$count(sessions)).toBe(0);
});

test('malformed login and verification bodies have field-level validation errors', async () => {
	using log = spyOn(console, 'error').mockImplementation(() => {});
	const login = await request('login', { email: 'malformed', password });
	expect(login.status).toBe(400);
	expect(await login.json()).toEqual({
		code: 'error_invalid',
		fields: { email: 'error_email_invalid' }
	});
	const verify = await request('login/verify', { code: 'xx' });
	expect(verify.status).toBe(400);
	expect(await verify.json()).toEqual({
		code: 'error_invalid',
		fields: { code: 'error_code_invalid' }
	});
	expect(log).not.toHaveBeenCalled();
});

test('verification with no challenge cookie is refused', async () => {
	const response = await request('login/verify', { code: '123456' });
	expect(response.status).toBe(401);
	expect(await response.json()).toEqual({ code: 'error_code_invalid' });
});

test('the login challenge has committed when the code is sent', async () => {
	await seedStaff();
	let committedCodes = 0;
	using delivery = spyOn(mail, 'sendMail');
	delivery.mockImplementation(async () => {
		committedCodes = await db.$count(otpCodes);
	});
	const response = await request('login', { email, password });
	expect(response.status).toBe(200);
	expect(committedCodes).toBe(1);
});

test('an audit failure rolls back the session, login time and code consumption together', async () => {
	await seedStaff();
	const { code, cookie } = await beginLogin();
	using log = spyOn(console, 'error');
	log.mockImplementation(() => {});
	using failedAudit = spyOn(audit, 'recordAudit');
	failedAudit.mockRejectedValueOnce(new Error('Audit unavailable'));
	const response = await request('login/verify', { code }, cookie);
	expect(response.status).toBe(500);
	expect(response.headers.has('set-cookie')).toBe(false);
	expect(await db.$count(sessions)).toBe(0);
	expect(await db.select({ at: accounts.lastLoginAt }).from(accounts)).toEqual([{ at: null }]);
	expect((await request('login/verify', { code }, cookie)).status).toBe(200);
	expect(await db.$count(auditLogs)).toBe(1);
});
