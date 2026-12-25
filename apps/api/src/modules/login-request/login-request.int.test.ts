import { beforeEach, expect, test } from 'bun:test';
import type { Locale } from '@grii/shared';
import { eq } from 'drizzle-orm';
import { db } from '../../db/client';
import { accounts, auditLogs, emailOutbox, loginRequests, people } from '../../db/schema';
import { resetDb } from '../../db/test-setup';
import { ConflictError, NotFoundError } from '../../errors';
import { requestPassword } from '../auth/password/password-service';
import { otherBranch, seedHousehold, signIn, callerAt } from '../person/test-fixtures';
import { nextIp, verifiedChallenge } from '../registration/test-fixtures';
import {
	approveLoginRequest,
	declineLoginRequest,
	listLoginRequests,
	submitLoginRequest
} from './service';

beforeEach(resetDb);

async function seedNoEmail(branchId: string) {
	const {
		people: [person]
	} = await seedHousehold(branchId, [{ birthDate: '1970-05-06' }]);
	return person;
}

async function ask(memberId: string, birthDate: string, email = 'ask@mail.id', locale?: Locale) {
	const challenge = await verifiedChallenge(email, 'login_request');
	return submitLoginRequest(challenge, { memberId, birthDate }, callerAt(nextIp(), locale));
}

test('a matching Member ID and birth date creates one pending request', async () => {
	const { branchId } = await signIn();
	const person = await seedNoEmail(branchId);
	await ask(person.memberId.toLowerCase(), '1970-05-06');
	const rows = await db.select().from(loginRequests);
	expect(rows).toMatchObject([
		{ personId: person.id, branchId, email: 'ask@mail.id', status: 'pending' }
	]);
	expect(await db.$count(auditLogs, eq(auditLogs.action, 'login_request.submitted'))).toBe(1);
});

test('no request when the details do not match, the person has an email, or one is pending', async () => {
	const { branchId } = await signIn();
	const person = await seedNoEmail(branchId);
	expect(await ask(person.memberId, '1970-05-07')).toBeUndefined();
	const {
		people: [withEmail]
	} = await seedHousehold(branchId, [{ birthDate: '1970-05-06', email: 'has@mail.id' }]);
	await ask(withEmail.memberId, '1970-05-06');
	expect(await db.$count(loginRequests)).toBe(0);
	await ask(person.memberId, '1970-05-06', 'one@mail.id');
	await ask(person.memberId, '1970-05-06', 'two@mail.id');
	expect(await db.$count(loginRequests)).toBe(1);
});

test('approving sets the email so the person can ask for a password', async () => {
	const { actor, branchId } = await signIn();
	const person = await seedNoEmail(branchId);
	await ask(person.memberId, '1970-05-06');
	const { items } = await listLoginRequests(actor, {});
	expect(items).toMatchObject([
		{ fullName: person.fullName, memberId: person.memberId, email: 'ask@mail.id' }
	]);
	await approveLoginRequest(actor, items[0].id);
	expect(await db.$count(auditLogs, eq(auditLogs.action, 'login_request.approved'))).toBe(1);
	const [saved] = await db.select().from(people).where(eq(people.id, person.id));
	expect(saved.email).toBe('ask@mail.id');
	expect((await requestPassword('ask@mail.id', callerAt(nextIp()))).challengeToken).toBeString();
	expect((await db.select().from(emailOutbox)).map((m) => m.toEmail)).toEqual(['ask@mail.id']);
	await expect(approveLoginRequest(actor, items[0].id)).rejects.toBeInstanceOf(ConflictError);
});

test('an email taken since the request blocks approval', async () => {
	const { actor, branchId } = await signIn();
	const person = await seedNoEmail(branchId);
	await ask(person.memberId, '1970-05-06');
	await seedHousehold(branchId, [{ email: 'ask@mail.id' }]);
	const { items } = await listLoginRequests(actor, {});
	await expect(approveLoginRequest(actor, items[0].id)).rejects.toMatchObject({
		code: 'error_email_unavailable'
	});
});

test('declining mails the reason; other branches see nothing', async () => {
	const { actor, branchId } = await signIn();
	const person = await seedNoEmail(branchId);
	await ask(person.memberId, '1970-05-06');
	const [row] = await db.select().from(loginRequests);
	const east = await otherBranch();
	const eastActor = {
		personId: actor.personId,
		roles: [{ role: 'branch_admin' as const, branchId: east }]
	};
	await expect(declineLoginRequest(eastActor, row.id, { reason: 'x' })).rejects.toBeInstanceOf(
		NotFoundError
	);
	expect((await listLoginRequests(eastActor, {})).items).toHaveLength(0);
	await declineLoginRequest(actor, row.id, { reason: 'We could not confirm it is you.' });
	expect(await db.$count(auditLogs, eq(auditLogs.action, 'login_request.declined'))).toBe(1);
	const [mail] = await db.select().from(emailOutbox);
	expect(mail).toMatchObject({ toEmail: 'ask@mail.id' });
	expect(mail.body).toContain('We could not confirm it is you.');
});

test('the queue hides requests for people removed or given an email since', async () => {
	const { actor, branchId } = await signIn();
	const [removed, emailed, waiting] = await Promise.all([
		seedNoEmail(branchId),
		seedNoEmail(branchId),
		seedNoEmail(branchId)
	]);
	await ask(removed.memberId, '1970-05-06', 'one@mail.id');
	await ask(emailed.memberId, '1970-05-06', 'two@mail.id');
	await ask(waiting.memberId, '1970-05-06', 'three@mail.id');
	await db.update(people).set({ deletedAt: new Date() }).where(eq(people.id, removed.id));
	await db.update(people).set({ email: 'own@mail.id' }).where(eq(people.id, emailed.id));
	const { items } = await listLoginRequests(actor, {});
	expect(items.map((item) => item.personId)).toEqual([waiting.id]);
});

test('a person removed since the request cannot be given a login', async () => {
	const { actor, branchId } = await signIn();
	const person = await seedNoEmail(branchId);
	await ask(person.memberId, '1970-05-06');
	await db.update(people).set({ deletedAt: new Date() }).where(eq(people.id, person.id));
	const [request] = await db.select().from(loginRequests);
	await expect(approveLoginRequest(actor, request.id)).rejects.toBeInstanceOf(ConflictError);
	const [saved] = await db.select().from(people).where(eq(people.id, person.id));
	expect(saved.email).toBeNull();
	expect(await db.$count(emailOutbox)).toBe(0);
});

test('the answer and the new account use the language of the request', async () => {
	const { actor, branchId } = await signIn();
	const [approved, declined, indonesian] = await Promise.all([
		seedNoEmail(branchId),
		seedNoEmail(branchId),
		seedNoEmail(branchId)
	]);
	await ask(approved.memberId, '1970-05-06', 'a@mail.id', 'en');
	await ask(declined.memberId, '1970-05-06', 'b@mail.id', 'en');
	await ask(indonesian.memberId, '1970-05-06', 'c@mail.id');
	const [first, second, third] = (await listLoginRequests(actor, {})).items;
	await approveLoginRequest(actor, first.id);
	await declineLoginRequest(actor, second.id, { reason: 'Data kurang' });
	await declineLoginRequest(actor, third.id, { reason: 'Data kurang' });
	expect(await db.select().from(emailOutbox).orderBy(emailOutbox.id)).toMatchObject([
		{ toEmail: 'a@mail.id', subject: 'Set your password' },
		{
			toEmail: 'b@mail.id',
			subject: 'Your login request was not approved',
			body: 'Your login request was not approved.\nReason: Data kurang'
		},
		{
			toEmail: 'c@mail.id',
			subject: 'Permintaan akses masuk Anda belum dapat disetujui',
			body: 'Permintaan akses masuk Anda belum dapat disetujui.\nAlasan: Data kurang'
		}
	]);
	const [account] = await db
		.select({ locale: accounts.locale })
		.from(accounts)
		.where(eq(accounts.personId, approved.id));
	expect(account.locale).toBe('en');
});

test('the emails follow the language of an account from before', async () => {
	const { actor, branchId } = await signIn();
	const person = await seedNoEmail(branchId);
	await db.insert(accounts).values({ personId: person.id, locale: 'id' });
	await ask(person.memberId, '1970-05-06', 'a@mail.id', 'en');
	await approveLoginRequest(actor, (await listLoginRequests(actor, {})).items[0].id);
	expect(await db.select().from(emailOutbox)).toMatchObject([
		{ toEmail: 'a@mail.id', subject: 'Buat kata sandi Anda' }
	]);
});
