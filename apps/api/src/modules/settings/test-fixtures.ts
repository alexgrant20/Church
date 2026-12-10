import { db } from '../../db/client';
import { branches, roleAssignments } from '../../db/schema';
import { withTestApp } from '../../db/test-setup';
import { createSession } from '../auth/session/session';
import { seedStaff } from '../auth/test-fixtures';
import type { Actor } from '../scope/actor';

export async function seedSettingsStaff() {
	const { personId, branchId } = await seedStaff();
	const admin: Actor = { personId, roles: [{ role: 'branch_admin', branchId }] };
	const superadmin: Actor = { personId, roles: [{ role: 'superadmin', branchId: null }] };
	const [other] = await db
		.insert(branches)
		.values({
			code: 'SBY',
			name: 'East',
			addressLine: 'Main Street',
			city: 'Surabaya',
			timezone: 'Asia/Jakarta'
		})
		.returning({ id: branches.id });
	const token = await db.transaction((tx) => createSession(tx, personId));
	return {
		admin,
		superadmin,
		branchId,
		otherBranchId: other.id,
		cookie: 'grii_session=' + token,
		grantSuperadmin: () => db.insert(roleAssignments).values({ personId, role: 'superadmin' })
	};
}

export async function request(method: string, path: string, cookie: string, body?: unknown) {
	const app = await withTestApp();
	return app.handle(
		new Request('http://localhost/api' + path, {
			method,
			headers: { 'content-type': 'application/json', cookie },
			body: JSON.stringify(body)
		})
	);
}
