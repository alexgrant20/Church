import { db } from '../../db/client';
import { accounts, branches, roleAssignments } from '../../db/schema';
import { createSession } from '../auth/session/session';
import { seedHousehold } from '../person/test-fixtures';

export async function signInPastor() {
	const [serving, home] = await db
		.insert(branches)
		.values(
			['PST', 'KBJ'].map((code) => ({
				code,
				name: code,
				addressLine: 'Main Street',
				city: 'Jakarta',
				timezone: 'Asia/Jakarta'
			}))
		)
		.returning({ id: branches.id });
	const {
		people: [pastor]
	} = await seedHousehold(home.id, [{ fullName: 'Pastor Jones', email: 'pastor@example.com' }]);
	await db.insert(accounts).values({ personId: pastor.id, passwordHash: 'set' });
	const [role] = await db
		.insert(roleAssignments)
		.values({ personId: pastor.id, role: 'pastor', branchId: serving.id })
		.returning({ id: roleAssignments.id });
	const token = await db.transaction((tx) => createSession(tx, pastor.id));
	return { pastor, role, serving, home, cookie: 'grii_session=' + token };
}
