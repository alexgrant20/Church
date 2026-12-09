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

async function setup(zone = 'Asia/Jakarta') {
	const admin = await signIn();
	await sql`update branches set timezone = ${zone} where id = ${admin.branchId}`;
	const response = await request(
		'POST',
		'branches/' + admin.branchId + '/service-templates',
		admin.cookie,
		template
	);
	expect(response.status).toBe(200);
	const { id } = await response.json();
	return { ...admin, id, zone, path: 'service-templates/' + id };
}

function dates(id: string, zone: string) {
	return sql`select id, deleted_at, to_char(starts_at at time zone ${zone}, 'YYYY-MM-DD HH24:MI') as local,
		extract(dow from starts_at at time zone ${zone})::int as weekday, starts_at >= now() as future
		from services where template_id = ${id} order by starts_at`;
}

for (const zone of ['Asia/Jakarta', 'Asia/Jayapura', 'Australia/Sydney']) {
	test('drafts follow local Sunday mornings in ' + zone, async () => {
		const { id } = await setup(zone);
		const [row] =
			await sql`select extract(dow from (now() at time zone ${zone})::date)::int as weekday`;
		const drafts = await dates(id, zone);
		expect(drafts).toHaveLength(13);
		if (row.weekday === 0) expect(drafts[0].weekday).toBe(0);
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
	expect(
		(await request('PATCH', path, cookie, { ...template, weekday: 3, startTime: '19:00' })).status
	).toBe(200);
	const after = new Map((await dates(id, zone)).map((row) => [row.id, row]));
	expect(after.get(rows[1].id)?.local).toBe(rows[1].local);
	expect(after.get(rows[2].id)?.local).toBe(rows[2].local);
	const wednesday = new Date(Date.parse(rows[3].local.slice(0, 10)) + 3 * 86_400_000)
		.toISOString()
		.slice(0, 10);
	expect(after.get(rows[3].id)?.local).toBe(wednesday + ' 19:00');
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

test('weekday changes keep the last week covered without generating a duplicate', async () => {
	const { id, zone, path, cookie } = await setup();
	const before = await dates(id, zone);
	const last = before.at(-1)!;
	await sql`update service_templates set generated_until = ${last.local.slice(0, 10)} where id = ${id}`;
	const response = await request('PATCH', path, cookie, { ...template, weekday: 6 });
	expect(response.status).toBe(200);
	const after = await dates(id, zone);
	const moved = after.find((row) => row.id === last.id);
	expect(moved?.weekday).toBe(6);
	const [watermark] =
		await sql`select generated_until::text from service_templates where id = ${id}`;
	expect(watermark.generated_until >= moved!.local.slice(0, 10)).toBe(true);
	expect(after.filter((row) => row.local === moved?.local)).toHaveLength(1);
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
