import { eq } from 'drizzle-orm';
import { db } from '../../db/client';
import { accounts, roleAssignments } from '../../db/schema';
import { request, seedHousehold, signIn } from '../person/test-fixtures';

export async function staffSetup() {
	const { cookie, branchId, personId: adminId } = await signIn();
	await db
		.update(accounts)
		.set({ email: 'admin@example.com' })
		.where(eq(accounts.personId, adminId));
	const [adminRole] = await db
		.insert(roleAssignments)
		.values({ personId: adminId, role: 'superadmin' })
		.returning();
	const {
		people: [person]
	} = await seedHousehold(branchId);
	const input = { personId: person.id, role: 'branch_admin', branchId, email: '  Budi@Mail.COM ' };
	const grant = (change = {}) => request('POST', 'staff', cookie, { ...input, ...change });
	const remove = (id: string) => request('DELETE', 'staff/roles/' + id, cookie);
	const account = async () =>
		(await db.select().from(accounts).where(eq(accounts.personId, person.id)))[0];
	return { adminId, adminRole, cookie, person, branchId, grant, remove, account };
}
