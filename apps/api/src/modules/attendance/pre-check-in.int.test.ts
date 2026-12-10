import { beforeEach, expect, test } from 'bun:test';
import { eq, isNull } from 'drizzle-orm';
import { db } from '../../db/client';
import { auditLogs, preCheckIns, services } from '../../db/schema';
import { resetDb } from '../../db/test-setup';
import { NotFoundError } from '../../errors';
import { request, seedHousehold, signIn } from '../person/test-fixtures';
import { memberServiceCheckIn } from './check-in/service';
import { doorCounts } from './door/service';
import { setPreCheckIn } from './pre-check-in/service';
import { at, makeService, member, memberCookie } from './test-fixtures';

beforeEach(resetDb);

test('admins switch on pre-check-in and household picks are replaced and audited', async () => {
	const admin = await signIn();
	const { actor, personIds } = await member(admin.branchId);
	const cookie = await memberCookie(actor);
	const now = new Date();
	const service = await makeService(admin.branchId, {
		startsAt: new Date(+now + 30 * 60_000),
		endsAt: new Date(+now + 90 * 60_000)
	});
	const setPicks = (personIds: string[]) =>
		request('PUT', 'services/' + service.id + '/pre-check-in', cookie, { personIds });
	const off = await setPicks(personIds);
	expect(off.status).toBe(409);
	expect(await off.json()).toEqual({ code: 'error_pre_check_in_off' });
	const changed = await request('PATCH', 'services/' + service.id, admin.cookie, {
		updatedAt: service.updatedAt.toISOString(),
		preCheckIn: true,
		preCheckInClosesAt: new Date(+now + 15 * 60_000).toISOString()
	});
	expect(changed.status).toBe(200);
	const [flagged] = await db
		.select({ edited: services.edited })
		.from(services)
		.where(eq(services.id, service.id));
	expect(flagged.edited).toBe(false);
	expect((await setPicks(personIds)).status).toBe(200);
	expect((await setPicks(personIds.slice(0, 2))).status).toBe(200);
	const rows = await db.select().from(preCheckIns).where(isNull(preCheckIns.deletedAt));
	expect(rows.map(({ personId }) => personId).sort()).toEqual(personIds.slice(0, 2).sort());
	expect(await db.$count(auditLogs, eq(auditLogs.action, 'pre_check_in.created'))).toBe(3);
	expect(await db.$count(auditLogs, eq(auditLogs.action, 'pre_check_in.removed'))).toBe(1);
	const card = await memberServiceCheckIn(actor, service.id, now);
	expect(card.preCheckIn).toMatchObject({
		on: true,
		open: true,
		picked: personIds.slice(0, 2).sort()
	});
	expect(await doorCounts(admin.actor, service.id, now)).toEqual({ now: 0, lastWeek: null });
	const publicDetail = await request('GET', 'public/services/' + service.id);
	expect(await publicDetail.json()).not.toHaveProperty('preCheckIn');
});

test('pre-check-in rejects outsiders and keeps earlier picks when the window closes', async () => {
	const { branchId } = await signIn();
	const { actor, personIds } = await member(branchId);
	const cookie = await memberCookie(actor);
	const outsider = (await seedHousehold(branchId)).people[0].id;
	const now = new Date();
	const closes = new Date(+now - 60_000);
	const service = await makeService(branchId, {
		preCheckIn: true,
		startsAt: new Date(+now + 60_000),
		endsAt: new Date(+now + 120_000),
		preCheckInClosesAt: closes
	});
	const defaultClose = await makeService(branchId, { preCheckIn: true });
	const path = 'services/' + service.id + '/pre-check-in';
	const beforeClosing = new Date(+closes - 60_000);
	await expect(setPreCheckIn(actor, service.id, [outsider], beforeClosing)).rejects.toThrow(
		NotFoundError
	);
	await setPreCheckIn(actor, service.id, personIds, beforeClosing);
	const response = await request('PUT', path, cookie, { personIds: [] });
	expect(response.status).toBe(409);
	expect(await response.json()).toEqual({ code: 'error_pre_check_in_closed' });
	await expect(setPreCheckIn(actor, defaultClose.id, personIds, at('08:00'))).rejects.toThrow(
		'error_pre_check_in_closed'
	);
	const card = await memberServiceCheckIn(actor, service.id, now);
	expect(card.preCheckIn).toEqual({
		on: true,
		open: false,
		closesAt: closes.toISOString(),
		picked: [...personIds].sort()
	});
	expect(await db.$count(preCheckIns, isNull(preCheckIns.deletedAt))).toBe(3);
});
