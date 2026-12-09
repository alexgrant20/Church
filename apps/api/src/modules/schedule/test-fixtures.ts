import { db } from '../../db/client';
import { accounts, roleAssignments } from '../../db/schema';
import { createSession } from '../auth/session/session';
import { otherBranch, request, seedHousehold, signIn } from '../person/test-fixtures';

export const oneOff = {
	name: 'Worship',
	date: '2027-02-07',
	startTime: '08:00',
	endTime: '10:00',
	language: 'en'
};
export type ScheduleRequest = ReturnType<typeof signedRequest>;

function signedRequest(cookie: string) {
	return (method: string, path: string, body?: unknown) => request(method, path, cookie, body);
}

export async function scheduleStaff(
	branchId: string,
	name: string,
	role: 'pastor' | 'branch_admin',
	homeBranchId = branchId
) {
	const email = name.toLowerCase().replaceAll(' ', '.') + '@example.com';
	const {
		people: [person]
	} = await seedHousehold(homeBranchId, [{ fullName: name, email }]);
	await db.insert(accounts).values({ personId: person.id, passwordHash: 'set' });
	await db.insert(roleAssignments).values({ personId: person.id, role, branchId });
	const token = await db.transaction((tx) => createSession(tx, person.id));
	return { person, email, send: signedRequest('grii_session=' + token) };
}

export async function scheduleSetup() {
	const host = await signIn();
	const other = await otherBranch();
	const guest = await scheduleStaff(other, 'East Admin', 'branch_admin');
	return {
		host: signedRequest(host.cookie),
		hostBranchId: host.branchId,
		guest: guest.send,
		guestBranchId: other
	};
}

export async function makeService(send: ScheduleRequest, branchId: string, fields = {}) {
	const response = await send('POST', 'branches/' + branchId + '/services', {
		...oneOff,
		...fields
	});
	if (!response.ok)
		throw new Error('Create service failed: ' + response.status + ' ' + (await response.text()));
	return response.json() as Promise<{
		id: string;
		updatedAt: string;
		startsAt: string;
		status: string;
	}>;
}
