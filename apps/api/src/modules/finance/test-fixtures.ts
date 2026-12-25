import { expect } from 'bun:test';
import { addMonths } from '@grii/shared';
import { db } from '../../db/client';
import { financeCategories, roleAssignments } from '../../db/schema';
import { memberCookie } from '../event/booking/test-fixtures';
import { todayIn } from '../member/access';
import { request, seedHousehold, signIn } from '../person/test-fixtures';

export const today = () => todayIn('Asia/Jakarta');
/** The month (`YYYY-MM`) that many months before this one. */
export const monthsAgo = (count: number) => addMonths(today().slice(0, 7), -count);

export async function cookieFor(branchId: string, role?: 'branch_admin' | 'pastor' | 'usher') {
	const {
		people: [{ id: personId }]
	} = await seedHousehold(branchId);
	if (role) await db.insert(roleAssignments).values({ personId, branchId, role });
	return memberCookie(personId);
}

/** A superadmin whose branch started its cashbook three months ago. */
export async function financeFixture() {
	const { branchId, personId, cookie, actor } = await signIn();
	await db.insert(roleAssignments).values({ personId, role: 'superadmin' });
	const [offering, building, donation, power] = await db
		.insert(financeCategories)
		.values([
			{ kind: 'offering', name: 'Main' },
			{ kind: 'offering', name: 'Building' },
			{ kind: 'income', name: 'Donation' },
			{ kind: 'expense', name: 'Power' }
		])
		.returning({ id: financeCategories.id });
	const path = 'branches/' + branchId + '/finance';
	const send = (method: string, to: string, body?: unknown) => request(method, to, cookie, body);
	const ok = async (method: string, to: string, body?: unknown) => {
		const response = await send(method, to, body);
		const json = await response.json();
		expect([response.status, json]).toEqual([200, json]);
		return json;
	};
	await ok('PUT', path, { firstMonth: monthsAgo(3), openingCash: 1000, openingBank: 5000 });
	const categories = {
		offering: offering.id,
		building: building.id,
		donation: donation.id,
		power: power.id
	};
	const expense = (fields: object = {}) => ({
		kind: 'expense',
		date: today(),
		categoryId: power.id,
		amount: 100,
		place: 'cash',
		...fields
	});
	const add = async (fields: object): Promise<string> =>
		(await ok('POST', path + '/entries', fields)).id;
	const refused = async (
		response: Promise<Response>,
		status: number,
		fields?: Record<string, string>
	) => {
		const result = await response;
		expect(result.status).toBe(status);
		if (fields) expect(await result.json()).toMatchObject({ fields });
	};
	return {
		branchId,
		personId,
		cookie,
		path,
		categories,
		expense,
		add,
		send,
		ok,
		refused,
		actor: { ...actor, roles: [{ role: 'superadmin' as const, branchId: null }] }
	};
}
