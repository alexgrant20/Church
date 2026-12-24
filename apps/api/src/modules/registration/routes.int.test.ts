import { beforeEach, expect, spyOn, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import { db } from '../../db/client';
import { accounts, loginRequests, registrations } from '../../db/schema';
import { resetDb } from '../../db/test-setup';
import { createSession } from '../auth/session/session';
import * as mail from '../mail/send';
import { request, seedHousehold, signIn } from '../person/test-fixtures';
import { member, registrant } from './test-fixtures';

beforeEach(resetDb);

const challengeOf = (res: Response) =>
	res.headers
		.getSetCookie()
		.find((c) => c.startsWith('grii_challenge='))
		?.split(';')[0] ?? '';

async function linkOf(cookie: string, branchId: string) {
	const res = await request('GET', `branches/${branchId}/registration-link`, cookie);
	expect(res.status).toBe(200);
	return (await res.json()).token as string;
}

test('a family registers through the link and staff approve it', async () => {
	const { branchId, cookie } = await signIn();
	const token = await linkOf(cookie, branchId);
	expect(await (await request('GET', `register/${token}`)).json()).toEqual({
		branchName: 'Central'
	});
	using sent = spyOn(mail, 'sendMail').mockResolvedValue();
	const asked = await request('POST', `register/${token}/code`, '', { email: 'family@mail.id' });
	expect(asked.status).toBe(202);
	const challenge = challengeOf(asked);
	const code = sent.mock.lastCall?.[2].match(/\b\d{6}\b/)?.[0];
	expect((await request('POST', `register/${token}/code/verify`, challenge, { code })).status).toBe(
		200
	);
	const people = [registrant({ fullName: 'Yohanes Family' }), member({ fullName: 'Maria Family' })];
	const submitted = await request('POST', `register/${token}`, challenge, { people });
	expect(submitted.status).toBe(201);
	expect(await submitted.json()).toEqual({});
	const queue = await (await request('GET', 'registrations', cookie)).json();
	expect(queue.items).toHaveLength(1);
	const id = queue.items[0].id;
	const detail = await (await request('GET', `registrations/${id}`, cookie)).json();
	const approved = await request('POST', `registrations/${id}/approve`, cookie, {
		householdId: detail.householdId
	});
	expect(approved.status).toBe(200);
	const found = await (await request('GET', 'people?q=Family', cookie)).json();
	expect(found.items.map((p: { fullName: string }) => p.fullName).sort()).toEqual([
		'Maria Family',
		'Yohanes Family'
	]);
});

test('a taken email gets the same reply as a free one, without a code', async () => {
	const { branchId, cookie } = await signIn();
	await seedHousehold(branchId, [{ email: 'taken@mail.id' }]);
	const token = await linkOf(cookie, branchId);
	using sent = spyOn(mail, 'sendMail').mockResolvedValue();
	const taken = await request('POST', `register/${token}/code`, '', { email: 'taken@mail.id' });
	expect(sent).not.toHaveBeenCalled();
	const free = await request('POST', `register/${token}/code`, '', { email: 'free@mail.id' });
	expect(sent).toHaveBeenCalledTimes(1);
	expect([taken.status, await taken.text()]).toEqual([free.status, await free.text()]);
	expect(challengeOf(taken)).toMatch(/^grii_challenge=[\w-]{43}$/);
	expect(challengeOf(free)).toMatch(/^grii_challenge=[\w-]{43}$/);
});

test('an unknown link is not found and members cannot open the queue', async () => {
	const { branchId } = await signIn();
	expect((await request('GET', 'register/nope')).status).toBe(404);
	expect((await request('POST', 'register/nope/code', '', { email: 'a@mail.id' })).status).toBe(
		404
	);
	const {
		people: [person]
	} = await seedHousehold(branchId, [{ email: 'member@mail.id' }]);
	await db.insert(accounts).values({ personId: person.id, passwordHash: 'set' });
	const cookie = 'grii_session=' + (await db.transaction((tx) => createSession(tx, person.id)));
	expect((await request('GET', 'registrations', cookie)).status).toBe(403);
	expect((await request('GET', `branches/${branchId}/registration-link`, cookie)).status).toBe(403);
	expect(await db.$count(accounts, eq(accounts.personId, person.id))).toBe(1);
});

test('the language on screen is kept with a registration and a login request', async () => {
	const { branchId, cookie } = await signIn();
	const token = await linkOf(cookie, branchId);
	const household = await seedHousehold(branchId, [
		{ birthDate: '1970-05-06' },
		{ birthDate: '1970-05-06' }
	]);
	using sent = spyOn(mail, 'sendMail').mockResolvedValue();
	async function submit(path: string, email: string, body: object, language: string) {
		const challenge = challengeOf(await request('POST', path + '/code', '', { email }));
		const code = sent.mock.lastCall?.[2].match(/\b\d{6}\b/)?.[0];
		await request('POST', path + '/code/verify', challenge, { code });
		expect((await request('POST', path, challenge, body, language)).ok).toBe(true);
	}
	const languages = ['en-US,en;q=0.9', ';;nonsense'];
	for (const [i, language] of languages.entries()) {
		await submit('register/' + token, `r${i}@mail.id`, { people: [registrant()] }, language);
		const { memberId } = household.people[i];
		await submit(
			'login-requests',
			`l${i}@mail.id`,
			{ memberId, birthDate: '1970-05-06' },
			language
		);
	}
	for (const table of [registrations, loginRequests])
		expect(await db.select({ locale: table.locale }).from(table).orderBy(table.id)).toEqual([
			{ locale: 'en' },
			{ locale: 'id' }
		]);
});
