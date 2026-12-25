import { beforeEach, expect, spyOn, test } from 'bun:test';
import { eq, isNotNull } from 'drizzle-orm';
import { db } from '../../db/client';
import { attendances, auditLogs, roleAssignments, services } from '../../db/schema';
import { resetDb } from '../../db/test-setup';
import { request, seedHousehold, signIn } from '../person/test-fixtures';
import type { Actor } from '../scope/actor';
import { checkIn } from './check-in/service';
import { setPreCheckIn } from './pre-check-in/service';
import { at, makeBranch, makeService, member, memberCookie } from './test-fixtures';

beforeEach(resetDb);

async function staffCookie(branchId: string, role: Actor['roles'][number]['role']) {
	const {
		people: [person]
	} = await seedHousehold(branchId);
	const actor = { personId: person.id, roles: [{ role, branchId }] };
	await db.insert(roleAssignments).values({ personId: person.id, role, branchId });
	return memberCookie(actor);
}

test('Joint Service attendance is readable by host and participant staff and splits visitors by Home Branch', async () => {
	const a = await makeBranch('BRANCHA');
	const b = await makeBranch('BRANCHB');
	const c = await makeBranch('BRANCHC');
	const d = await makeBranch('BRANCHD');
	const service = await makeService(c.id, { walkInCount: 2, preCheckIn: true }, [b.id]);
	for (const branch of [a, b, d]) {
		const { actor, personIds } = await member(branch.id);
		await checkIn(
			actor,
			{ serviceId: service.id, personIds: personIds.slice(0, 1), method: 'check_in_page' },
			at('08:10')
		);
		if (branch === a) await setPreCheckIn(actor, service.id, personIds, at('07:45'));
		const other = await makeService(c.id, { preCheckIn: true });
		await setPreCheckIn(actor, other.id, personIds, at('07:45'));
		const row = { personId: personIds[1], checkedInByPersonId: actor.personId };
		await db.insert(attendances).values([
			{ ...row, serviceId: other.id, method: 'staff' },
			{ ...row, serviceId: service.id, method: 'staff', deletedAt: new Date() }
		]);
	}
	const host = await staffCookie(c.id, 'branch_admin');
	const participant = await staffCookie(b.id, 'branch_admin');
	const pastor = await staffCookie(b.id, 'pastor');
	const unrelated = await staffCookie(a.id, 'branch_admin');
	const path = 'services/' + service.id + '/attendance';
	const expectedPath = 'services/' + service.id + '/expected-walk-ins';
	expect((await request('PUT', expectedPath, participant, { count: 4 })).status).toBe(404);
	expect((await request('PUT', expectedPath, host, { count: 4 })).status).toBe(200);
	const expected = {
		service: {
			id: service.id,
			name: service.name,
			branchId: c.id,
			branchName: c.name,
			timezone: 'Asia/Jakarta',
			startsAt: service.startsAt.toISOString()
		},
		checkedIn: 3,
		walkIns: 2,
		total: 5,
		expected: 7,
		expectedWalkIns: 4,
		byHomeBranch: [a, b, d].map(({ id, name }) => ({ branchId: id, branchName: name, count: 1 }))
	};
	for (const cookie of [host, participant, pastor]) {
		const response = await request('GET', path, cookie);
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual(expected);
	}
	expect((await request('GET', path, unrelated)).status).toBe(404);
	expect((await request('GET', path, await staffCookie(c.id, 'usher'))).status).toBe(403);
	const list = await request('GET', path + '/people?limit=2', participant);
	const { items, nextCursor } = await list.json();
	expect(items).toHaveLength(2);
	for (const item of items) {
		expect(Object.keys(item).sort()).toEqual([
			'age',
			'checkedIn',
			'checkedInAt',
			'fullName',
			'homeBranchName',
			'householdId',
			'householdName',
			'householdSize',
			'memberId',
			'method',
			'nickname',
			'personId'
		]);
		expect(item).toMatchObject({ checkedIn: true, method: 'check_in_page' });
	}
	const rest = await request('GET', path + '/people?limit=2&cursor=' + nextCursor, participant);
	const page = await rest.json();
	expect(page.items).toHaveLength(1);
	expect(new Set([...items, ...page.items].map(({ personId }) => personId)).size).toBe(3);
	expect(page.nextCursor).toBeNull();
});

test('host staff can add and undo attendance after the window, with audits', async () => {
	const host = await signIn();
	const joint = await makeBranch('JOINT');
	const participant = await staffCookie(joint.id, 'branch_admin');
	const service = await makeService(
		host.branchId,
		{
			startsAt: new Date(Date.now() - 180_000),
			endsAt: new Date(Date.now() - 60_000)
		},
		[joint.id]
	);
	const {
		personIds: [personId, relativeId]
	} = await member(joint.id);
	const path = 'services/' + service.id + '/attendance';
	expect((await request('POST', path, participant, { personIds: [personId] })).status).toBe(404);
	const result = await request('POST', path, host.cookie, { personIds: [personId] });
	expect(result.status).toBe(200);
	expect(await result.json()).toEqual({ checkedIn: [personId], alreadyCheckedIn: [] });
	const [row] = await db.select().from(attendances);
	expect(row).toMatchObject({ personId, serviceId: service.id, method: 'staff', deletedAt: null });
	const other = await makeService(host.branchId);
	const kept = { checkedInByPersonId: personId, method: 'staff' as const };
	await db.insert(attendances).values([
		{ ...kept, serviceId: other.id, personId },
		{ ...kept, serviceId: service.id, personId: relativeId }
	]);
	expect((await request('DELETE', path, host.cookie, { personId })).status).toBe(200);
	const removed = await db.select().from(attendances).where(isNotNull(attendances.deletedAt));
	expect(removed.map(({ id }) => id)).toEqual([row.id]);
	const audit = await db
		.select({ action: auditLogs.action })
		.from(auditLogs)
		.where(eq(auditLogs.entityId, row.id));
	expect(audit.map(({ action }) => action).sort()).toEqual([
		'attendance.created',
		'attendance.removed'
	]);
});

test('host staff search the whole church for a closed service; participant staff get 404', async () => {
	const host = await signIn();
	const joint = await makeBranch('JOINT');
	const participant = await staffCookie(joint.id, 'branch_admin');
	const service = await makeService(
		host.branchId,
		{ startsAt: new Date(Date.now() - 180_000), endsAt: new Date(Date.now() - 60_000) },
		[joint.id]
	);
	const {
		personIds: [personId]
	} = await member(joint.id);
	const path = 'services/' + service.id + '/attendance/search?q=alex';
	expect((await request('GET', path, participant)).status).toBe(404);
	const result = await request('GET', path, host.cookie);
	expect(result.status).toBe(200);
	const body = await result.json();
	expect(body.items.map((item: { personId: string }) => item.personId)).toContain(personId);
	expect(body.items[0]).not.toHaveProperty('email');
});

test('the grid loads 30 head counts in one grouped query', async () => {
	const { branchId, cookie, personId } = await signIn();
	const rows = await db
		.insert(services)
		.values(
			Array.from({ length: 30 }, (_, index) => ({
				branchId,
				name: 'Service ' + index,
				language: 'en' as const,
				startsAt: at('08:00'),
				endsAt: at('10:00'),
				walkInCount: index
			}))
		)
		.returning();
	for (const deletedAt of [new Date(), null])
		await db.insert(attendances).values(
			rows.map(({ id }) => ({
				serviceId: id,
				personId,
				checkedInByPersonId: personId,
				method: 'staff' as const,
				deletedAt
			}))
		);
	using queries = spyOn(db.$client, 'unsafe');
	const response = await request(
		'GET',
		'branches/' + branchId + '/services?from=2026-12-10&to=2026-12-10',
		cookie
	);
	const { items }: { items: { id: string; headCount: number }[] } = await response.json();
	expect(items).toHaveLength(30);
	const counts = new Map<string, number>(items.map(({ id, headCount }) => [id, headCount]));
	for (const row of rows) expect(counts.get(row.id)).toBe(row.walkInCount + 1);
	const countQueries = queries.mock.calls.filter(([sql]) =>
		sql.toLowerCase().includes('"attendances"')
	);
	expect(countQueries).toHaveLength(1);
	expect(countQueries[0][0].toLowerCase()).toContain('group by');
});
