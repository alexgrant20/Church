import { beforeEach, expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import { db } from '../../db/client';
import { people, roleAssignments } from '../../db/schema';
import { resetDb } from '../../db/test-setup';
import type { Actor } from '../scope/actor';
import { grantRole } from '../staff/service';
import { updatePerson } from './service';
import { otherBranch, request, seedHousehold, signIn } from './test-fixtures';

beforeEach(resetDb);

async function setup(role: 'superadmin' | 'pastor' | 'usher', email: string | null) {
	const admin = await signIn();
	const { people: rows } = await seedHousehold(admin.branchId, [{ fullName: 'Holder', email }]);
	const branchId = role === 'superadmin' ? null : await otherBranch();
	await db.insert(roleAssignments).values({ personId: rows[0].id, role, branchId });
	return { ...admin, holder: rows[0] };
}

const stored = async (id: string) => (await db.select().from(people).where(eq(people.id, id)))[0];

test.each(['superadmin', 'pastor', 'usher'] as const)(
	'a branch admin cannot change the login of a %s who lives in the branch',
	async (role) => {
		const { cookie, holder } = await setup(role, 'holder@mail.id');
		const patch = (fields: object) =>
			request('PATCH', 'people/' + holder.id, cookie, {
				...fields,
				updatedAt: holder.updatedAt.toISOString()
			});
		for (const fields of [
			{ email: 'evil@mail.id' },
			{ email: null },
			{ birthDate: '2015-01-01' }
		]) {
			const response = await patch(fields);
			expect(response.status).toBe(403);
			expect(await response.json()).toEqual({
				code: 'error_forbidden',
				fields: { [Object.keys(fields)[0]]: 'error_superadmin_only' }
			});
		}
		expect(await stored(holder.id)).toEqual(holder);
		// The edit form sends every field, so unchanged ones must pass.
		const { email, birthDate } = holder;
		expect((await patch({ email, birthDate, phone: '+62811111' })).status).toBe(200);
	}
);

test('a superadmin still changes the email and birth date of a role holder', async () => {
	const { actor, holder } = await setup('pastor', 'holder@mail.id');
	const superadmin: Actor = { ...actor, roles: [{ role: 'superadmin', branchId: null }] };
	const fields = { email: 'new@mail.id', birthDate: '1981-01-01' };
	await updatePerson(superadmin, holder.id, {
		...fields,
		updatedAt: holder.updatedAt.toISOString()
	});
	expect(await stored(holder.id)).toMatchObject(fields);
});

test('granting usher cannot give a role holder without an email a new login', async () => {
	const { actor, branchId, holder } = await setup('superadmin', null);
	await expect(
		grantRole(actor, { personId: holder.id, email: 'evil@mail.id', role: 'usher', branchId })
	).rejects.toMatchObject({ fields: { email: 'error_superadmin_only' } });
	expect((await stored(holder.id)).email).toBeNull();
});
