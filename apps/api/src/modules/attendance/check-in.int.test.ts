import { beforeEach, expect, spyOn, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import { db } from '../../db/client';
import { attendances, auditLogs, settings } from '../../db/schema';
import { resetDb } from '../../db/test-setup';
import * as audit from '../audit/record';
import { request, seedHousehold } from '../person/test-fixtures';
import { checkIn, myCheckInCard, openServices } from './check-in/service';
import { at, makeBranch, makeService, member, memberCookie } from './test-fixtures';

beforeEach(resetDb);

test('Home check-in writes one audited attendance per household member across retries', async () => {
	const branch = await makeBranch('HOME');
	const { actor, personIds } = await member(branch.id);
	const service = await makeService(branch.id);
	const input = { serviceId: service.id, personIds, method: 'home' };
	expect(await checkIn(actor, input, at('08:30'))).toEqual({
		checkedIn: personIds,
		alreadyCheckedIn: []
	});
	expect(await checkIn(actor, input, at('08:30'))).toEqual({
		checkedIn: [],
		alreadyCheckedIn: personIds
	});
	const rows = await db.select().from(attendances);
	expect(rows).toHaveLength(3);
	for (const row of rows)
		expect(row).toMatchObject({ method: 'home', checkedInByPersonId: actor.personId });
	const logs = await db.select().from(auditLogs).where(eq(auditLogs.action, 'attendance.created'));
	expect(logs).toHaveLength(3);
	for (const log of logs)
		expect(log).toMatchObject({ actorPersonId: actor.personId, branchId: branch.id });
});

test('a member visiting B can check in to a Joint Service hosted by C via the API', async () => {
	const home = await makeBranch('HOME');
	const visiting = await makeBranch('VISIT');
	const host = await makeBranch('HOST');
	const { actor, personIds } = await member(home.id);
	const cookie = await memberCookie(actor);
	const now = new Date();
	const times = { startsAt: new Date(+now - 60_000), endsAt: new Date(+now + 60_000) };
	const service = await makeService(host.id, times, [visiting.id]);
	await makeService(visiting.id, { ...times, status: 'draft' });
	expect((await openServices(visiting.id, now)).map(({ id }) => id)).toEqual([service.id]);
	const branches = await request('GET', 'check-in/branches?q=VIS', cookie);
	expect(await branches.json()).toEqual({
		items: [{ code: 'VISIT', name: 'VISIT' }],
		nextCursor: null
	});
	const list = await request('GET', 'check-in/VISIT/services', cookie);
	expect(await list.json()).toMatchObject([{ id: service.id }]);
	const input = { serviceId: service.id, method: 'check_in_page', personIds };
	const outsider = (await seedHousehold(home.id)).people[0];
	expect(
		(await request('POST', 'check-in', cookie, { ...input, personIds: [outsider.id] })).status
	).toBe(404);
	expect((await request('POST', 'check-in', cookie, input)).status).toBe(200);
	expect(await db.$count(attendances, eq(attendances.method, 'check_in_page'))).toBe(3);
	const ordinary = await makeService(visiting.id, times);
	expect(
		(await request('POST', 'check-in', cookie, { ...input, serviceId: ordinary.id })).status
	).toBe(200);
	const closed = await makeService(host.id, {
		startsAt: new Date(+now - 180_000),
		endsAt: new Date(+now - 60_000)
	});
	const result = await request('POST', 'check-in', cookie, { ...input, serviceId: closed.id });
	expect(result.status).toBe(409);
	expect(await result.json()).toEqual({ code: 'error_check_in_closed' });
	const card = await request('GET', 'me/check-in/services/' + service.id, cookie);
	expect(card.headers.get('Cache-Control')).toContain('no-store');
	expect(await card.json()).toMatchObject({ service: { id: service.id }, open: true });
});

test('Home keeps an ongoing service and shows checked-in state for each household member', async () => {
	const branch = await makeBranch('HOME');
	const { actor, personIds } = await member(branch.id);
	const service = await makeService(branch.id);
	const next = await makeService(branch.id, { startsAt: at('12:00'), endsAt: at('14:00') });
	await checkIn(
		actor,
		{ serviceId: service.id, personIds: [personIds[0]], method: 'home' },
		at('09:10')
	);
	const row = { personId: personIds[1], checkedInByPersonId: actor.personId };
	await db.insert(attendances).values([
		{ ...row, serviceId: next.id, method: 'staff' },
		{ ...row, serviceId: service.id, method: 'staff', deletedAt: new Date() }
	]);
	const card = await myCheckInCard(actor, at('09:10'));
	expect(card).toMatchObject({ service: { id: service.id }, open: true });
	for (const row of card!.household) expect(row.checkedIn).toBe(row.personId === personIds[0]);
	expect(await myCheckInCard(actor, at('10:00'))).toMatchObject({
		service: { id: next.id },
		open: false
	});
});

test('Joint Service opening uses the host setting rather than the participant setting', async () => {
	const participant = await makeBranch('VISIT');
	const host = await makeBranch('HOST');
	const { actor, personIds } = await member(participant.id);
	const service = await makeService(host.id, {}, [participant.id]);
	await db.insert(settings).values([
		{ branchId: host.id, key: 'checkIn.opensMinutes', value: 15 },
		{ branchId: participant.id, key: 'checkIn.opensMinutes', value: 90 }
	]);
	expect(await openServices(participant.id, at('07:30'))).toEqual([]);
	const input = { serviceId: service.id, personIds, method: 'home' };
	await expect(checkIn(actor, input, at('07:30'))).rejects.toThrow('error_check_in_closed');
	expect(await openServices(participant.id, at('07:45'))).toMatchObject([{ id: service.id }]);
	expect((await checkIn(actor, input, at('07:45'))).checkedIn).toEqual(personIds);
});

test('a failed audit rolls back the entire household check-in', async () => {
	const branch = await makeBranch('HOME');
	const { actor, personIds } = await member(branch.id);
	const service = await makeService(branch.id);
	using record = spyOn(audit, 'recordAudit').mockRejectedValueOnce(new Error('Audit unavailable'));
	await expect(
		checkIn(actor, { serviceId: service.id, personIds, method: 'home' }, at('08:30'))
	).rejects.toThrow('Audit unavailable');
	expect(record).toHaveBeenCalledTimes(1);
	expect(await db.$count(attendances)).toBe(0);
	expect(await db.$count(auditLogs)).toBe(0);
});
