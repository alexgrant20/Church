import { db } from '../../db/client';
import { accounts, branches, serviceBranches, services } from '../../db/schema';
import { createSession } from '../auth/session/session';
import { seedHousehold } from '../person/test-fixtures';
import type { Actor } from '../scope/actor';

export function at(time: string, day = '2026-12-10') {
	return new Date(day + 'T' + time + ':00+07:00');
}

export async function makeBranch(code: string, timezone = 'Asia/Jakarta') {
	const [branch] = await db
		.insert(branches)
		.values({
			code,
			name: code,
			timezone,
			city: 'Jakarta',
			addressLine: 'Main Street'
		})
		.returning();
	return branch;
}

export async function makeService(
	branchId: string,
	patch: Partial<typeof services.$inferInsert> = {},
	joints: string[] = []
) {
	const [service] = await db
		.insert(services)
		.values({
			branchId,
			name: 'Morning Service',
			startsAt: at('08:00'),
			endsAt: at('10:00'),
			language: 'en',
			status: 'published',
			visitingSpeakerName: 'Guest Speaker',
			...patch
		})
		.returning();
	if (joints.length)
		await db
			.insert(serviceBranches)
			.values(joints.map((branchId) => ({ serviceId: service.id, branchId })));
	return service;
}

export async function member(branchId: string) {
	const family = await seedHousehold(branchId, [
		{ householdRelation: 'head', fullName: 'Alex Stone' },
		{ householdRelation: 'spouse', fullName: 'Sam Stone' },
		{ householdRelation: 'child', fullName: 'Jo Stone', birthDate: '2020-01-01' }
	]);
	const personIds = family.people.map(({ id }) => id);
	const actor: Actor = { personId: personIds[0], roles: [] };
	return { actor, personIds, family };
}

export async function memberCookie(actor: Actor) {
	await db
		.insert(accounts)
		.values({ personId: actor.personId, passwordHash: 'set', passwordSetAt: new Date() });
	return 'grii_session=' + (await db.transaction((tx) => createSession(tx, actor.personId)));
}
