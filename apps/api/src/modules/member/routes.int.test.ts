import { beforeEach, expect, spyOn, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import { db } from '../../db/client';
import { accounts, people } from '../../db/schema';
import { resetDb } from '../../db/test-setup';
import { createSession } from '../auth/session/session';
import * as mail from '../mail/send';
import { request, seedHousehold, signIn } from '../person/test-fixtures';
import { seedFamily } from './test-fixtures';

beforeEach(resetDb);

const challengeOf = (res: Response) =>
	res.headers
		.getSetCookie()
		.find((c) => c.startsWith('grii_challenge='))
		?.split(';')[0] ?? '';

async function memberCookie(personId: string) {
	await db
		.update(people)
		.set({ email: `${personId}@mail.id` })
		.where(eq(people.id, personId));
	await db.insert(accounts).values({ personId, passwordHash: 'set' });
	return 'grii_session=' + (await db.transaction((tx) => createSession(tx, personId)));
}

test('a member reads, edits and changes email through /me', async () => {
	const { branchId } = await signIn();
	const { byName } = await seedFamily(branchId);
	const cookie = await memberCookie(byName.Parent.id);
	const household = await request('GET', 'me/household', cookie);
	expect((await household.json()).people).toHaveLength(5);
	const child = byName.Child;
	expect((await request('GET', `me/people/${child.id}`, cookie)).status).toBe(200);
	const patched = await request('PATCH', `me/people/${child.id}`, cookie, {
		phone: '081234567890',
		updatedAt: child.updatedAt.toISOString()
	});
	expect(patched.status).toBe(200);
	const spouse = byName.Spouse;
	const refused = await request('PATCH', `me/people/${spouse.id}`, cookie, {
		phone: '081234567890',
		updatedAt: spouse.updatedAt.toISOString()
	});
	expect(refused.status).toBe(403);
	using sent = spyOn(mail, 'sendMail').mockResolvedValue();
	const asked = await request('POST', `me/people/${child.id}/email/code`, cookie, {
		email: 'kid@mail.id'
	});
	expect(asked.status).toBe(202);
	const code = sent.mock.lastCall?.[2].match(/\b\d{6}\b/)?.[0];
	const both = `${cookie}; ${challengeOf(asked)}`;
	expect((await request('POST', `me/people/${child.id}/email`, both, { code })).status).toBe(200);
	const added = await request('POST', 'me/additions', cookie, {
		fullName: 'Baby',
		sex: 'male',
		birthDate: new Date().toISOString().slice(0, 10),
		addressLine: 'Main Street',
		provinceCode: '31',
		cityCode: '31.71',
		householdRelation: 'child'
	});
	expect(added.status).toBe(201);
});

test('login requests: same public reply, staff only queue', async () => {
	const { branchId, cookie } = await signIn();
	await seedHousehold(branchId, [{ email: 'taken@mail.id' }]);
	using sent = spyOn(mail, 'sendMail').mockResolvedValue();
	const taken = await request('POST', 'login-requests/code', '', { email: 'taken@mail.id' });
	const free = await request('POST', 'login-requests/code', '', { email: 'free@mail.id' });
	expect(sent).toHaveBeenCalledTimes(1);
	expect([taken.status, await taken.text()]).toEqual([free.status, await free.text()]);
	expect(taken.status).toBe(202);
	const code = sent.mock.lastCall?.[2].match(/\b\d{6}\b/)?.[0];
	const challenge = challengeOf(free);
	expect((await request('POST', 'login-requests/code/verify', challenge, { code })).status).toBe(
		200
	);
	const submitted = await request('POST', 'login-requests', challenge, {
		memberId: 'GRII-999999',
		birthDate: '1970-01-01'
	});
	expect(submitted.status).toBe(202);
	expect((await request('GET', 'login-requests', cookie)).status).toBe(200);
	const { byName } = await seedFamily(branchId);
	const member = await memberCookie(byName.Teen.id);
	expect((await request('GET', 'login-requests', member)).status).toBe(403);
	expect((await request('GET', 'me/household', '')).status).toBe(401);
});
