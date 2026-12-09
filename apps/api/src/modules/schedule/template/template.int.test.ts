import { beforeEach, expect, test } from 'bun:test';
import { sql as query } from 'drizzle-orm';
import { db } from '../../../db/client';
import { resetDb } from '../../../db/test-setup';
import { otherBranch, request, signIn } from '../../person/test-fixtures';
import { draftStart } from './repository';
import { ensureDrafts } from './service';

beforeEach(resetDb);
const sql = db.$client;
const template = {
	name: 'Worship',
	weekday: 0,
	startTime: '08:00',
	durationMinutes: 120,
	language: 'id'
};

async function setup(zone = 'Asia/Jakarta', fields = {}) {
	const admin = await signIn();
	await sql`update branches set timezone = ${zone} where id = ${admin.branchId}`;
	const response = await request(
		'POST',
		'branches/' + admin.branchId + '/service-templates',
		admin.cookie,
		{ ...template, ...fields }
	);
	expect(response.status).toBe(200);
	const { id } = await response.json();
	return { ...admin, id, zone, path: 'service-templates/' + id };
}

function dates(id: string, zone: string) {
	return sql`select id, deleted_at, to_char(starts_at at time zone ${zone}, 'YYYY-MM-DD HH24:MI') as local,
		extract(dow from starts_at at time zone ${zone})::int as weekday, starts_at > now() as future
		from services where template_id = ${id} order by starts_at`;
}

for (const zone of ['Asia/Jakarta', 'Asia/Jayapura', 'Australia/Sydney']) {
	test('drafts follow local Sunday mornings in ' + zone, async () => {
		const { id } = await setup(zone);
		const drafts = await dates(id, zone);
		expect(drafts.length).toBeGreaterThanOrEqual(12);
		expect(drafts.every((draft) => draft.weekday === 0 && draft.local.endsWith('08:00'))).toBe(
			true
		);
	});
}

test('daily generation skips dates already generated, including removed dates', async () => {
	const { id, zone } = await setup();
	const rows = await dates(id, zone);
	await sql`update services set deleted_at = now() where id = ${rows[2].id}`;
	expect(await ensureDrafts()).toBe(0);
	expect(await ensureDrafts()).toBe(0);
	const after = await dates(id, zone);
	expect(after.map((row) => row.id)).toEqual(rows.map((row) => row.id));
	expect(after[2].deleted_at).not.toBeNull();
});

test('template changes update untouched drafts in place and removal preserves exceptions', async () => {
	const { id, zone, path, cookie } = await setup();
	const rows = await dates(id, zone);
	await sql`update services set edited = true where id = ${rows[1].id}`;
	await sql`update services set status = 'published', visiting_speaker_name = 'Guest' where id = ${rows[2].id}`;
	expect((await request('PATCH', path, cookie, { ...template, startTime: '19:00' })).status).toBe(
		200
	);
	const after = new Map((await dates(id, zone)).map((row) => [row.id, row]));
	expect(after.get(rows[1].id)?.local).toBe(rows[1].local);
	expect(after.get(rows[2].id)?.local).toBe(rows[2].local);
	expect(after.get(rows[3].id)?.local).toBe(rows[3].local.slice(0, 10) + ' 19:00');
	expect((await request('DELETE', path, cookie)).status).toBe(200);
	const live = (await dates(id, zone)).filter((row) => !row.deleted_at);
	expect(live.map((row) => row.id)).toEqual([
		...rows.filter((row) => !row.future).map((row) => row.id),
		rows[1].id,
		rows[2].id
	]);
	const audits = await sql`select action from audit_logs where entity_id = ${id} order by id`;
	expect(audits.map((row) => row.action)).toEqual([
		'service_template.created',
		'service_template.updated',
		'service_template.removed'
	]);
});

test('an admin receives 404 for another branch’s templates', async () => {
	const { cookie } = await setup();
	const other = await otherBranch();
	expect((await request('GET', 'branches/' + other + '/service-templates', cookie)).status).toBe(
		404
	);
});

for (const [from, to] of [
	[0, 6],
	[6, 0]
]) {
	test(`weekday change ${from} to ${to} regenerates future dates and preserves exceptions`, async () => {
		const { id, zone, path, cookie } = await setup('Asia/Jayapura', { weekday: from });
		const old = (await dates(id, zone)).filter((row) => row.future);
		await sql`update services set edited = true where id = ${old[1].id}`;
		await sql`update services set status = 'published', visiting_speaker_name = 'Guest' where id = ${old[2].id}`;
		await sql`update services set deleted_at = now() where id = ${old[3].id}`;
		expect((await request('PATCH', path, cookie, { ...template, weekday: to })).status).toBe(200);
		const after = await dates(id, zone);
		const byId = new Map(after.map((row) => [row.id, row]));
		expect(byId.get(old[0].id)).toMatchObject({
			local: old[0].local,
			deleted_at: expect.anything()
		});
		expect(byId.get(old[1].id)).toMatchObject({ local: old[1].local, deleted_at: null });
		expect(byId.get(old[2].id)).toMatchObject({ local: old[2].local, deleted_at: null });
		expect(byId.get(old[3].id)).toMatchObject({
			local: old[3].local,
			deleted_at: expect.anything()
		});
		const live = after.filter((row) => !row.deleted_at && row.weekday === to);
		const expected = await sql`
			select to_char(day, 'YYYY-MM-DD') || ' 08:00' as local
			from generate_series((now() at time zone ${zone})::date::timestamp,
				(now() at time zone ${zone})::date::timestamp + interval '90 days', interval '1 day') day
			where extract(dow from day) = ${to}
				and (day + interval '8 hours') at time zone ${zone} > now()
			order by day`;
		expect(live.map((row) => row.local)).toEqual(expected.map((row) => row.local));
		expect(await ensureDrafts(id)).toBe(0);
	});
}

test('generation skips a template start already elapsed today', async () => {
	const zone = 'Asia/Jakarta';
	const [today] = await sql`select extract(dow from now() at time zone ${zone})::int as weekday`;
	const { id } = await setup(zone, { weekday: today.weekday, startTime: '00:00' });
	const drafts = await dates(id, zone);
	expect(drafts[0]?.future).toBe(true);
});

test('the draft start expression follows Sydney’s offset on either side of DST', async () => {
	const startsAt = draftStart(query`d`, query`time '08:00'`, query`'Australia/Sydney'`);
	const rows = await db.execute<{ instant: string }>(query`
		select ${startsAt} as instant
		from (values (date '2027-03-28'), (date '2027-04-11')) as dates(d)
		order by d
	`);
	expect(rows.map(({ instant }) => new Date(instant).toISOString())).toEqual([
		'2027-03-27T21:00:00.000Z',
		'2027-04-10T22:00:00.000Z'
	]);
});

test('template pages select only the requested branch and continue by id', async () => {
	const { branchId, cookie, id } = await setup();
	const path = 'branches/' + branchId + '/service-templates';
	const response = await request('POST', path, cookie, { ...template, name: 'Evening worship' });
	expect(response.status).toBe(200);
	const second = await response.json();
	const first = await (await request('GET', path + '?limit=1', cookie)).json();
	expect(first).toEqual({ items: [expect.objectContaining({ id })], nextCursor: id });
	const next = await (await request('GET', path + '?limit=1&cursor=' + id, cookie)).json();
	expect(next).toEqual({ items: [expect.objectContaining({ id: second.id })], nextCursor: null });
});
