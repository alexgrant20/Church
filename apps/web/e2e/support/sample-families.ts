import { expect, type APIRequestContext } from '@playwright/test';
import { jakarta, nik } from './identity';

const address = { addressLine: 'Jl. Kemang Raya No. 12', ...jakarta };

const families = [
	[
		{
			fullName: 'Budi Santoso',
			nickname: 'Budi',
			sex: 'male',
			birthDate: '1978-04-12',
			householdRelation: 'head'
		},
		{
			fullName: 'Maria Santoso',
			sex: 'female',
			birthDate: '1981-09-03',
			householdRelation: 'spouse'
		},
		{ fullName: 'Kevin Santoso', sex: 'male', birthDate: '2009-01-20', householdRelation: 'child' }
	],
	[
		{
			fullName: 'Lina Wijaya',
			sex: 'female',
			birthDate: '1990-06-15',
			householdRelation: 'head',
			phone: '081234567890'
		},
		{
			fullName: 'Elisabeth Margaretha Widjajakusuma Puspaningrum',
			nickname: 'Lisa',
			sex: 'female',
			birthDate: '1962-11-30',
			householdRelation: 'other'
		}
	]
] as const;

export async function createSampleFamilies(request: APIRequestContext, branchId: string) {
	const created: { id: string; people: { id: string }[] }[] = [];
	for (const people of families) {
		const response = await request.post('/api/households', {
			data: {
				branchId,
				people: people.map((person) => ({
					...address,
					...person,
					identityType: 'nik',
					identityNumber: nik()
				}))
			}
		});
		expect(response.ok()).toBe(true);
		created.push(await response.json());
	}
	return created;
}
