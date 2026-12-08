import { beforeEach, expect, spyOn, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import { db } from '../../db/client';
import { accounts, auditLogs, branches, people, roleAssignments } from '../../db/schema';
import { resetDb } from '../../db/test-setup';
import { email, password, responseCookie } from '../auth/test-fixtures';
import * as mail from '../mail/send';
import { otherBranch, request, seedHousehold } from '../person/test-fixtures';
import { staffSetup } from './test-fixtures';

beforeEach(resetDb);

test('a mixed-case grant with spaces allows password setup and two-step login by the normalized email', async () => {
	const { grant, account, person } = await staffSetup();
	expect((await grant()).ok).toBe(true);
	expect(await account()).toMatchObject({ passwordSetAt: null, passwordHash: null });
	const [stored] = await db.select().from(people).where(eq(people.id, person.id));
	expect(stored.email).toBe(email);
	using sent = spyOn(mail, 'sendMail').mockResolvedValue();
	for (const path of ['password', 'login']) {
		const start = await request(
			'POST',
			'auth/' + path,
			'',
			path === 'password' ? { email } : { email, password }
		);
		expect(start.ok).toBe(true);
		const challenge = responseCookie(start, 'grii_challenge').cookie;
		expect(sent.mock.lastCall?.[0]).toBe(email);
		const code = sent.mock.lastCall?.[2].match(/\b\d{6}\b/)?.[0];
		const verified = await request('POST', 'auth/' + path + '/verify', challenge, {
			code,
			password
		});
		expect(verified.ok).toBe(true);
		if (path === 'login') {
			const session = responseCookie(verified, 'grii_session').cookie;
			expect(await (await request('GET', 'auth/me', session)).json()).toMatchObject({
				personId: person.id
			});
		}
	}
});

test('staff pages contain people with all their live role ids and branch codes', async () => {
	const { cookie, adminId, adminRole, person, grant, branchId } = await staffSetup();
	const firstRole = await (await grant()).json();
	const east = await otherBranch();
	const secondRole = await (await grant({ branchId: east })).json();
	const { people: others } = await seedHousehold(branchId, [
		{ email: 'one@mail.com' },
		{ email: 'two@mail.com', deletedAt: new Date() }
	]);
	await db.insert(accounts).values(others.map((p) => ({ personId: p.id })));
	await db.insert(roleAssignments).values(
		others.map((p) => ({
			personId: p.id,
			role: 'branch_admin' as const,
			branchId,
			deletedAt: p.deletedAt ? null : new Date()
		}))
	);
	const first = await (await request('GET', 'staff?limit=1', cookie)).json();
	expect(first).toMatchObject({
		items: [
			{
				personId: adminId,
				roles: [
					{ role: 'branch_admin', branchCode: 'JKT' },
					{ id: adminRole.id, role: 'superadmin', branchCode: null }
				]
			}
		],
		nextCursor: adminId
	});
	const last = await (
		await request('GET', 'staff?limit=1&cursor=' + first.nextCursor, cookie)
	).json();
	expect(last).toMatchObject({
		items: [
			{
				personId: person.id,
				fullName: person.fullName,
				email,
				roles: [
					{ id: firstRole.id, branchId, branchCode: 'JKT' },
					{ id: secondRole.id, branchId: east, branchCode: 'EAST' }
				]
			}
		],
		nextCursor: null
	});
});

test('invalid cursors and role ids give field errors, while missing or removed grant targets give 404', async () => {
	const { cookie, person, grant, remove } = await staffSetup();
	const cursor = await request('GET', 'staff?cursor=bad', cookie);
	expect(cursor.status).toBe(400);
	expect(await cursor.json()).toMatchObject({ fields: { cursor: 'error_invalid' } });
	const id = await remove('bad');
	expect(id.status).toBe(400);
	expect(await id.json()).toMatchObject({ fields: { id: 'error_invalid' } });
	const removed = await otherBranch();
	await db.update(branches).set({ deletedAt: new Date() }).where(eq(branches.id, removed));
	expect((await grant({ branchId: removed })).status).toBe(404);
	expect((await grant({ personId: crypto.randomUUID() })).status).toBe(404);
	await db.update(people).set({ deletedAt: new Date() }).where(eq(people.id, person.id));
	expect((await grant()).status).toBe(404);
	expect(await db.$count(auditLogs)).toBe(0);
});
