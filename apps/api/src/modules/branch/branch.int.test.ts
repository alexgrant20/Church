import { beforeEach, expect, setSystemTime, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import { db } from '../../db/client';
import { auditLogs, branches, roleAssignments } from '../../db/schema';
import { resetDb, withTestApp } from '../../db/test-setup';
import { createSession } from '../auth/session/session';
import { seedStaff } from '../auth/test-fixtures';

beforeEach(resetDb);

const fields = {
	name: 'East Branch',
	addressLine: '12 Main Street',
	city: 'Surabaya',
	timezone: 'Asia/Jakarta'
};
const newBranch = { ...fields, code: 'SBY' };

async function signIn(superadmin = false) {
	const { personId, branchId } = await seedStaff();
	if (superadmin) await db.insert(roleAssignments).values({ personId, role: 'superadmin' });
	const token = await db.transaction((tx) => createSession(tx, personId));
	return { personId, branchId, cookie: 'grii_session=' + token };
}

async function request(method: string, path = '', cookie = '', body?: unknown) {
	const app = await withTestApp();
	return app.handle(
		new Request('http://localhost/api/branches' + path, {
			method,
			headers: { 'content-type': 'application/json', cookie },
			body: JSON.stringify(body)
		})
	);
}

test('all branch endpoints require a session', async () => {
	const edit = { ...fields, updatedAt: new Date().toISOString() };
	for (const response of [
		await request('GET'),
		await request('GET', '/' + crypto.randomUUID()),
		await request('POST', '', '', newBranch),
		await request('PATCH', '/' + crypto.randomUUID(), '', edit)
	]) {
		expect(response.status).toBe(401);
		expect(await response.json()).toEqual({ code: 'error_signed_out' });
	}
});

test('branch scope and soft deletion filter the list before pagination', async () => {
	const { personId, branchId, cookie } = await signIn();
	const [other, removed] = await db
		.insert(branches)
		.values([
			newBranch,
			{ ...fields, code: 'BDG', deletedAt: new Date() },
			{ ...fields, code: 'MLG' }
		])
		.returning({ id: branches.id });
	expect((await request('GET', '/' + other.id, cookie)).status).toBe(404);
	await db.insert(roleAssignments).values([
		{ personId, role: 'branch_admin', branchId: other.id },
		{ personId, role: 'branch_admin', branchId: removed.id }
	]);
	const first = await (await request('GET', '?limit=1', cookie)).json();
	expect(first).toMatchObject({ items: [{ id: branchId }], nextCursor: branchId });
	const second = await (await request('GET', '?limit=1&cursor=' + first.nextCursor, cookie)).json();
	expect(await (await request('GET', '/' + other.id, cookie)).json()).toEqual(second.items[0]);
	expect((await request('GET', '/' + removed.id, cookie)).status).toBe(404);
	expect(second).toEqual({
		items: [{ ...newBranch, id: other.id, updatedAt: expect.any(String) }],
		nextCursor: null
	});
	await db.insert(roleAssignments).values({ personId, role: 'superadmin' });
	expect((await request('GET', '/' + other.id, cookie)).status).toBe(200);
	const all = await (await request('GET', '', cookie)).json();
	expect(all.items.map((row: { code: string }) => row.code)).toEqual(['JKT', 'SBY', 'MLG']);
});

test('a branch admin cannot create or edit a branch', async () => {
	const { branchId, cookie } = await signIn();
	const create = await request('POST', '', cookie, newBranch);
	const edit = await request('PATCH', '/' + branchId, cookie, {
		...fields,
		updatedAt: new Date().toISOString()
	});
	for (const response of [create, edit]) {
		expect(response.status).toBe(403);
		expect(await response.json()).toEqual({ code: 'error_forbidden' });
	}
	expect(await db.$count(branches)).toBe(1);
	expect(await db.$count(auditLogs)).toBe(0);
});

test('branch pages default to 50 rows and never exceed 100', async () => {
	const { cookie } = await signIn(true);
	const rows = Array.from({ length: 100 }, (_, i) => ({
		...fields,
		code: String.fromCharCode(65 + Math.floor(i / 26), 65 + (i % 26))
	}));
	await db.insert(branches).values(rows);
	const first = await (await request('GET', '', cookie)).json();
	expect(first.items).toHaveLength(50);
	const largest = await (await request('GET', '?limit=200', cookie)).json();
	expect(largest.items).toHaveLength(100);
	const last = await (await request('GET', '?cursor=' + largest.nextCursor, cookie)).json();
	expect(last.items).toHaveLength(1);
	expect(last.nextCursor).toBeNull();
});

test('creating a branch audits its fields and a duplicate code returns a field error', async () => {
	const { personId, cookie } = await signIn(true);
	const response = await request('POST', '', cookie, newBranch);
	expect(response.ok).toBe(true);
	const branch = await response.json();
	expect(branch).toMatchObject({
		...newBranch,
		id: expect.any(String),
		updatedAt: expect.any(String)
	});
	const duplicate = await request('POST', '', cookie, newBranch);
	expect(duplicate.status).toBe(400);
	expect(await duplicate.json()).toEqual({
		code: 'error_invalid',
		fields: { code: 'error_branch_code_taken' }
	});
	const logs = await db.select().from(auditLogs);
	expect(logs).toHaveLength(1);
	expect(logs[0]).toMatchObject({
		actorPersonId: personId,
		action: 'branch.created',
		entityType: 'branch',
		entityId: branch.id,
		branchId: branch.id
	});
	expect(logs[0].diff).toEqual({
		code: { after: 'SBY' },
		name: { after: 'East Branch' },
		addressLine: { after: '12 Main Street' },
		city: { after: 'Surabaya' },
		timezone: { after: 'Asia/Jakarta' }
	});
});

test('an unchanged PATCH requires the current version and leaves the row and audit log untouched', async () => {
	const { cookie } = await signIn(true);
	const [branch] = (await (await request('GET', '', cookie)).json()).items;
	const edit = (updatedAt: string) =>
		request('PATCH', '/' + branch.id, cookie, { ...branch, updatedAt });
	const stale = await edit(new Date(Date.parse(branch.updatedAt) - 1).toISOString());
	expect(stale.status).toBe(409);
	const response = await edit(branch.updatedAt);
	expect(response.status).toBe(200);
	expect(await response.json()).toEqual(branch);
	const [stored] = await db.select({ updatedAt: branches.updatedAt }).from(branches);
	expect(stored.updatedAt.toISOString()).toBe(branch.updatedAt);
	expect(await db.$count(auditLogs)).toBe(0);
});

test('simultaneous edits of one version save and audit only the winning change', async () => {
	const { personId, cookie } = await signIn(true);
	const [original] = await db.insert(branches).values(newBranch).returning();
	const edit = (city: string) =>
		request('PATCH', '/' + original.id, cookie, {
			...fields,
			code: 'CHANGED',
			city,
			updatedAt: original.updatedAt.toISOString()
		});
	// Both requests can arrive in the same millisecond as the version they loaded.
	setSystemTime(original.updatedAt);
	try {
		const attempts = await Promise.all([edit('Bandung'), edit('Malang')]);
		expect(attempts.map((r) => r.status).sort()).toEqual([200, 409]);
		const saved = await attempts.find((r) => r.ok)!.json();
		expect(await attempts.find((r) => !r.ok)!.json()).toEqual({ code: 'error_conflict' });
		expect(['Bandung', 'Malang']).toContain(saved.city);
		expect(saved.updatedAt).not.toBe(original.updatedAt.toISOString());
		const [stored] = await db.select().from(branches).where(eq(branches.id, original.id));
		expect(stored.city).toBe(saved.city);
		expect(stored.code).toBe('SBY');
		const logs = await db.select().from(auditLogs);
		expect(logs).toHaveLength(1);
		expect(logs[0]).toMatchObject({
			action: 'branch.updated',
			entityType: 'branch',
			entityId: original.id,
			branchId: original.id,
			actorPersonId: personId
		});
		expect(logs[0].diff).toEqual({ city: { before: 'Surabaya', after: saved.city } });
	} finally {
		setSystemTime();
	}
});

test('editing a malformed id returns 400, while missing and removed branches return 404', async () => {
	const { cookie } = await signIn(true);
	const [removed] = await db
		.insert(branches)
		.values({ ...newBranch, deletedAt: new Date() })
		.returning();
	const edit = (id: string) =>
		request('PATCH', '/' + id, cookie, { ...fields, updatedAt: removed.updatedAt.toISOString() });
	const invalid = await edit('bad-id');
	expect(invalid.status).toBe(400);
	expect(await invalid.json()).toEqual({ code: 'error_invalid', fields: { id: 'error_invalid' } });
	expect((await edit(crypto.randomUUID())).status).toBe(404);
	expect((await edit(removed.id)).status).toBe(404);
	const read = await request('GET', '/bad-id', cookie);
	expect(read.status).toBe(400);
	expect(await read.json()).toEqual({ code: 'error_invalid', fields: { id: 'error_invalid' } });
	expect((await request('GET', '/' + removed.id, cookie)).status).toBe(404);
	expect(await db.$count(auditLogs)).toBe(0);
});
