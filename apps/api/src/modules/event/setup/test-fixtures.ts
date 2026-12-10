import { expect } from 'bun:test';
import { request } from '../../person/test-fixtures';

export const eventFields = {
	title: 'Retreat',
	description: '**Welcome**',
	location: 'Main Hall',
	bookingOpensAt: '2027-01-01T00:00:00.000Z',
	bookingClosesAt: '2027-02-01T00:00:00.000Z'
};

export const sessionFields = {
	name: 'Saturday',
	startsAt: '2027-02-02T00:00:00.000Z',
	endsAt: '2027-02-03T00:00:00.000Z'
};

export async function makeEvent(cookie: string, branchId: string, fields = {}) {
	const response = await request('POST', 'events', cookie, { ...eventFields, branchId, ...fields });
	expect(response.status, await response.clone().text()).toBe(200);
	return ((await response.json()) as { id: string }).id;
}
