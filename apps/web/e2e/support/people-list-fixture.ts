import { expect, type APIRequestContext } from '@playwright/test';
import type { PersonInput } from '@grii/shared';
import { jakarta, nik } from './identity';

export const branchName = 'Gereja Reformed Injili Indonesia Serpong';
export const longName = 'Adriana Margaretha Widjajakusuma Puspaningrum Soerjaningrati';

export async function seedPeople(request: APIRequestContext) {
	const response = await request.post('/api/branches', {
		data: {
			code: 'TST',
			name: branchName,
			addressLine: '1 Test Street',
			city: 'Serpong',
			timezone: 'Asia/Jakarta'
		}
	});
	expect(response.ok()).toBe(true);
	const { id: branchId } = await response.json();
	const ids: string[] = [];
	for (let start = 0; start < 120; start += 20) {
		const people = Array.from({ length: 20 }, (_, offset): PersonInput => {
			const i = start + offset;
			return {
				fullName: i === 0 ? longName : i === 1 ? 'Budi Santoso' : 'Person ' + Math.floor(i / 2),
				nickname: i === 0 ? 'Budi' : null,
				sex: i === 0 ? 'female' : 'male',
				birthDate: '1990-01-02',
				...jakarta,
				identityType: 'nik',
				identityNumber: nik(),
				addressLine: '1 Test Street',
				householdRelation: offset === 0 ? 'head' : 'other'
			};
		});
		const household = await request.post('/api/households', { data: { branchId, people } });
		expect(household.ok()).toBe(true);
		ids.push(...(await household.json()).people.map((person: { id: string }) => person.id));
	}
	return { branchId, ids };
}
