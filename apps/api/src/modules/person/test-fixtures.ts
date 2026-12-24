import type { Locale } from '@grii/shared';
import { db } from '../../db/client';
import { branches, households, people } from '../../db/schema';
import { withTestApp } from '../../db/test-setup';
import { createSession } from '../auth/session/session';
import { seedStaff } from '../auth/test-fixtures';
import type { Actor } from '../scope/actor';
import { sealPersonFields } from './identity';

export const callerAt = (ip: string, locale: Locale = 'id') => ({ ip, locale });

export const fields = {
	fullName: 'Alex Stone',
	sex: 'male',
	birthDate: '1980-02-29',
	addressLine: 'Main Street',
	countryCode: 'ID',
	provinceCode: '31',
	cityCode: '31.71',
	householdRelation: 'other'
} as const;

export async function signIn() {
	const { personId, branchId } = await seedStaff();
	const token = await db.transaction((tx) => createSession(tx, personId));
	const actor: Actor = { personId, roles: [{ role: 'branch_admin', branchId }] };
	return { actor, branchId, personId, cookie: 'grii_session=' + token };
}

export async function request(
	method: string,
	path: string,
	cookie = '',
	body?: unknown,
	language = ''
) {
	const app = await withTestApp();
	return app.handle(
		new Request('http://localhost/api/' + path, {
			method,
			headers: { 'content-type': 'application/json', cookie, 'accept-language': language },
			body: JSON.stringify(body)
		})
	);
}

export async function otherBranch() {
	const [row] = await db
		.insert(branches)
		.values({
			name: 'East',
			code: 'EAST',
			addressLine: 'High Street',
			city: 'Surabaya',
			timezone: 'Asia/Jakarta'
		})
		.returning({ id: branches.id });
	return row.id;
}

export async function seedHousehold(
	branchId: string,
	members: (Partial<typeof people.$inferInsert> & { identityNumber?: string | null })[] = [{}]
) {
	const [household] = await db.insert(households).values({}).returning({ id: households.id });
	const rows = await db
		.insert(people)
		.values(
			members.map((member) => ({
				...fields,
				...sealPersonFields(member),
				homeBranchId: branchId,
				householdId: household.id
			}))
		)
		.returning();
	return { id: household.id, people: rows };
}

let nikCount = 0;
export function nik() {
	nikCount += 1;
	return {
		identityType: 'nik',
		identityNumber: '3174' + String(nikCount).padStart(12, '0')
	} as const;
}

export function daysAgo(days: number) {
	return new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
}

export function newPerson() {
	return { ...fields, ...nik() };
}
