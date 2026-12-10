import { beforeEach, expect, test } from 'bun:test';
import { eq, isNull } from 'drizzle-orm';
import { db } from '../../db/client';
import {
	attendances,
	auditLogs,
	roleAssignments,
	services,
	serviceTemplates
} from '../../db/schema';
import { resetDb } from '../../db/test-setup';
import { request, seedHousehold } from '../person/test-fixtures';
import type { Actor } from '../scope/actor';
import {
	changeWalkIns,
	doorCheckIn,
	doorCounts,
	doorFamilyCheckIn,
	searchCheckInPeople,
	undoCheckIn
} from './door/service';
import { at, makeBranch, makeService, memberCookie } from './test-fixtures';

beforeEach(resetDb);

async function usher(branchId: string): Promise<Actor> {
	const {
		people: [person]
	} = await seedHousehold(branchId, [{ fullName: 'Door Volunteer' }]);
	const role = { personId: person.id, role: 'usher' as const, branchId };
	await db.insert(roleAssignments).values(role);
	return { personId: person.id, roles: [role] };
}

test('door search ranks the host first and exposes only the check-in projection', async () => {
	const host = await makeBranch('HOST');
	const visiting = await makeBranch('VISIT');
	const actor = await usher(visiting.id);
	const now = new Date();
	const service = await makeService(
		host.id,
		{ startsAt: new Date(+now - 60_000), endsAt: new Date(+now + 60_000) },
		[visiting.id]
	);
	const local = (
		await seedHousehold(host.id, [{ fullName: 'Zane Wijaya', householdRelation: 'head' }])
	).people[0];
	const other = (
		await seedHousehold(visiting.id, [
			{ fullName: 'Andreas Wijaya', phone: '12345678', email: 'visitor@example.com' }
		])
	).people[0];
	await doorCheckIn(actor, { serviceId: service.id, personIds: [other.id] }, now);
	const search = (q: string) => searchCheckInPeople(actor, { q, serviceId: service.id }, now);
	const results = await search('wij');
	expect(results.items.map(({ personId }) => personId)).toEqual([local.id, other.id]);
	expect(results.items[0]).toMatchObject({
		householdSize: 1,
		householdName: 'Zane Wijaya',
		homeBranchName: 'HOST'
	});
	expect(results.items[1].checkedIn).toBe(true);
	for (const item of results.items)
		expect(Object.keys(item).sort()).toEqual([
			'age',
			'checkedIn',
			'fullName',
			'homeBranchName',
			'householdId',
			'householdName',
			'householdSize',
			'memberId',
			'nickname',
			'personId'
		]);
	expect((await search('wija')).items.some(({ fullName }) => fullName === 'Andreas Wijaya')).toBe(
		true
	);
	expect((await search(other.memberId)).items.map(({ personId }) => personId)).toEqual([other.id]);
	const response = await request(
		'GET',
		'door/people?serviceId=' + service.id + '&q=wi',
		await memberCookie(actor)
	);
	expect(response.status).toBe(400);
	expect(await response.json()).toMatchObject({ fields: { q: 'error_search_too_short' } });
	const denied = await request(
		'GET',
		'door/people?serviceId=' + service.id + '&q=wij',
		await memberCookie(await usher((await makeBranch('OTHER')).id))
	);
	expect(denied.status).toBe(404);
});

test('Family check-in keeps an earlier attendance and returns everyone', async () => {
	const branch = await makeBranch('HOST');
	const actor = await usher(branch.id);
	const family = await seedHousehold(branch.id, [{}, {}, {}, {}]);
	const ids = family.people.map(({ id }) => id);
	const service = await makeService(branch.id);
	const now = at('08:05');
	await doorCheckIn(actor, { serviceId: service.id, personIds: [ids[0]] }, now);
	const result = await doorFamilyCheckIn(
		actor,
		{ serviceId: service.id, householdId: family.id },
		now
	);
	expect(result.alreadyCheckedIn).toEqual([ids[0]]);
	expect(result.checkedIn.sort()).toEqual(ids.slice(1).sort());
	expect(await db.$count(attendances, isNull(attendances.deletedAt))).toBe(4);
});

test('two ushers tapping Family concurrently each see everyone checked in', async () => {
	const branch = await makeBranch('HOST');
	const first = await usher(branch.id);
	const second = await usher(branch.id);
	const family = await seedHousehold(branch.id, [{}, {}, {}, {}]);
	const expected = family.people.map(({ id }) => id).sort();
	const service = await makeService(branch.id);
	const input = { serviceId: service.id, householdId: family.id };
	const results = await Promise.all(
		[first, second].map((actor) => doorFamilyCheckIn(actor, input, at('08:05')))
	);
	for (const { checkedIn, alreadyCheckedIn } of results)
		expect([...checkedIn, ...alreadyCheckedIn].sort()).toEqual(expected);
	expect(await db.$count(attendances, isNull(attendances.deletedAt))).toBe(4);
	expect(await db.$count(auditLogs, eq(auditLogs.action, 'attendance.created'))).toBe(4);
});

test('walk-ins stay at zero and door undo is limited to the check-in window', async () => {
	const branch = await makeBranch('HOST');
	const actor = await usher(branch.id);
	const service = await makeService(branch.id);
	const { id: serviceId } = service;
	const now = at('08:05');
	expect(await changeWalkIns(actor, { serviceId, delta: -1 }, now)).toEqual({ walkIns: 0 });
	const [unchanged] = await db
		.select({ updatedAt: services.updatedAt })
		.from(services)
		.where(eq(services.id, serviceId));
	expect(unchanged.updatedAt).toEqual(service.updatedAt);
	expect(await changeWalkIns(actor, { serviceId, delta: 1 }, now)).toEqual({ walkIns: 1 });
	const [counted] = await db
		.select({ updatedAt: services.updatedAt })
		.from(services)
		.where(eq(services.id, serviceId));
	// A walk-in tap must not change the version a sermon or service save checks.
	expect(counted.updatedAt).toEqual(service.updatedAt);
	expect(await db.$count(auditLogs, eq(auditLogs.action, 'service.walk_ins_changed'))).toBe(1);
	const personId = actor.personId;
	await doorCheckIn(actor, { serviceId, personIds: [personId] }, now);
	await expect(undoCheckIn(actor, { serviceId, personId }, at('10:00'))).rejects.toThrow(
		'error_check_in_closed'
	);
	expect(await db.$count(attendances, isNull(attendances.deletedAt))).toBe(1);
	await undoCheckIn(actor, { serviceId, personId }, now);
	expect(await db.$count(attendances, isNull(attendances.deletedAt))).toBe(0);
	expect(await db.$count(auditLogs, eq(auditLogs.action, 'attendance.removed'))).toBe(1);
});

test('same-minute door counts use the previous local date across daylight saving', async () => {
	const branch = await makeBranch('AUS', 'Australia/Sydney');
	const actor = await usher(branch.id);
	const [template] = await db
		.insert(serviceTemplates)
		.values({
			branchId: branch.id,
			name: 'Morning Service',
			weekday: 0,
			startTime: '00:30',
			durationMinutes: 120,
			language: 'en',
			generatedUntil: '2026-10-11'
		})
		.returning();
	const previous = await makeService(branch.id, {
		templateId: template.id,
		walkInCount: 2,
		startsAt: new Date('2026-10-04T00:30:00+10:00'),
		endsAt: new Date('2026-10-04T03:30:00+11:00')
	});
	const service = await makeService(branch.id, {
		templateId: template.id,
		walkInCount: 1,
		startsAt: new Date('2026-10-11T00:30:00+11:00'),
		endsAt: new Date('2026-10-11T02:30:00+11:00')
	});
	const { people } = await seedHousehold(
		branch.id,
		Array.from({ length: 8 }, () => ({}))
	);
	await db.insert(attendances).values(
		people.map(({ id }, index) => ({
			serviceId: previous.id,
			personId: id,
			checkedInByPersonId: actor.personId,
			method: 'door' as const,
			createdAt: new Date(+previous.startsAt + (index < 5 ? 5 : 6) * 60_000)
		}))
	);
	const now = new Date(+service.startsAt + 5 * 60_000);
	await doorCheckIn(actor, { serviceId: service.id, personIds: [actor.personId] }, now);
	expect(await doorCounts(actor, service.id, now)).toEqual({ now: 1, lastWeek: 5 });
});
