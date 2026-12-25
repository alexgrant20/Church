import { beforeEach, expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import { db } from '../../db/client';
import { people } from '../../db/schema';
import { resetDb } from '../../db/test-setup';
import { decryptValue } from '../../lib/crypto';
import { sealIdentity } from './identity';
import { fields, request, signIn } from './test-fixtures';

beforeEach(resetDb);

const nik = '3174010101010001';
const masked = '••••••••••••0001';

function create(cookie: string, branchId: string, identityType: string, identityNumber: string) {
	return request('POST', 'households', cookie, {
		branchId,
		people: [{ ...fields, householdRelation: 'head', identityType, identityNumber }]
	});
}

test.each([
	['nik', '3174 0101 0101 0001', nik],
	['passport', ' a1234567 ', 'A1234567']
] as const)(
	'normalizes %s before matching and rejects the second live person',
	async (type, typed, normalized) => {
		const { cookie, branchId } = await signIn();
		const response = await create(cookie, branchId, type, typed);
		expect(response.status).toBe(200);
		const {
			people: [person]
		} = await response.json();
		const [stored] = await db.select().from(people).where(eq(people.id, person.id));
		expect(stored.identityHash).toEqual(sealIdentity(type, normalized).identityHash);
		expect(decryptValue(stored.identityCipher!, 'identity')).toBe(normalized);
		const duplicate = await create(cookie, branchId, type, normalized);
		expect(duplicate.status).toBe(400);
		expect(await duplicate.json()).toMatchObject({
			fields: { identityNumber: 'error_identity_unavailable' }
		});
	}
);

test('person, household creation, staff family and member household show masked identity only', async () => {
	const { cookie, branchId, personId } = await signIn();
	const created = await create(cookie, branchId, 'nik', nik);
	expect(created.status).toBe(200);
	const createdJson = await created.text();
	const {
		people: [person]
	} = JSON.parse(createdJson);
	const staff = await request('GET', 'people/' + person.id, cookie);
	expect(staff.status).toBe(200);
	const staffJson = await staff.text();
	expect(JSON.parse(staffJson).householdMembers[0].identityMasked).toBe(masked);
	await db
		.update(people)
		.set({ householdId: person.householdId, householdRelation: 'spouse' })
		.where(eq(people.id, personId));
	const member = await request('GET', 'me/household', cookie);
	expect(member.status).toBe(200);
	for (const json of [createdJson, staffJson, await member.text()]) {
		expect(json).toContain('"identityMasked":"' + masked + '"');
		expect(json).not.toContain(nik);
		expect(json).not.toMatch(/"identity(?:Number|Cipher|Hash)"/);
	}
});

async function savedIdentity() {
	const { cookie, branchId } = await signIn();
	const created = await create(cookie, branchId, 'nik', nik);
	const {
		people: [person]
	} = await created.json();
	const path = 'people/' + person.id;
	const stored = async () => (await db.select().from(people).where(eq(people.id, person.id)))[0];
	const patch = (updatedAt: Date, fields: object) =>
		request('PATCH', path, cookie, { updatedAt, ...fields });
	const history = async () =>
		(await (await request('GET', path + '/history', cookie)).json()).items;
	return { stored, patch, history };
}

test('staff edits with omitted and blank numbers preserve the cipher and audit changes only', async () => {
	const { stored, patch, history } = await savedIdentity();
	const before = await stored();
	for (const [index, input] of [{}, { identityType: 'nik', identityNumber: ' ' }].entries()) {
		const response = await patch((await stored()).updatedAt, {
			nickname: 'Edit ' + index,
			...input
		});
		expect(response.status).toBe(200);
		expect((await stored()).identityCipher).toEqual(before.identityCipher);
		expect((await history())[0].diff).not.toHaveProperty('identityNumber');
	}
});

test('staff type changes require a number, replacement re-seals and paired null clears', async () => {
	const { stored, patch, history } = await savedIdentity();
	const before = await stored();
	const rejected = await patch(before.updatedAt, { identityType: 'passport' });
	expect(rejected.status).toBe(400);
	expect(await rejected.json()).toMatchObject({ fields: { identityNumber: 'error_required' } });
	expect(await stored()).toEqual(before);
	const saved = await patch(before.updatedAt, {
		identityType: 'passport',
		identityNumber: 'a1234567'
	});
	expect(saved.status).toBe(200);
	const after = await stored();
	expect(after.identityCipher).not.toEqual(before.identityCipher);
	expect((await history())[0].diff).toEqual({ identityNumber: { changed: true } });
	expect((await patch(after.updatedAt, { identityType: null, identityNumber: null })).status).toBe(
		200
	);
	expect(await stored()).toMatchObject({
		identityType: null,
		identityCipher: null,
		identityHash: null,
		identityMasked: null
	});
});
