import { beforeEach, expect, test } from 'bun:test';
import { db } from '../../../db/client';
import { resetDb } from '../../../db/test-setup';
import { otherBranch, request, signIn } from '../../person/test-fixtures';
import { scheduleStaff } from '../../schedule/test-fixtures';
import { eventFields, makeEvent, sessionFields } from './test-fixtures';

beforeEach(resetDb);

const ticket = { name: 'General', price: 100 };
const addOn = { name: 'Bus', price: 50 };
const question = { label: 'Allergies', kind: 'text' };

async function setup() {
	const { branchId, cookie } = await signIn();
	const id = await makeEvent(cookie, branchId);
	const event = 'events/' + id;
	const send = (method: string, path: string, body?: unknown) =>
		request(method, path, cookie, body);
	const add = async (kind: string, input: unknown) => {
		const response = await send('POST', event + '/' + kind, input);
		expect(response.status, await response.clone().text()).toBe(200);
		return ((await response.json()) as { id: string }).id;
	};
	return { id, event, send, add };
}

test('validates session end and capacity', async () => {
	const { event, send } = await setup();
	for (const [patch, field] of [
		[{ endsAt: sessionFields.startsAt }, 'endsAt'],
		[{ capacity: 0 }, 'capacity']
	] as const) {
		const response = await send('POST', event + '/sessions', { ...sessionFields, ...patch });
		expect(response.status).toBe(400);
		expect(await response.json()).toMatchObject({ fields: { [field]: 'error_invalid' } });
	}
});

test('validates ticket money, early-bird terms, age range and quota', async () => {
	const { event, send, add } = await setup();
	await add('sessions', sessionFields);
	for (const [patch, field, code = 'error_invalid'] of [
		[{ price: -1 }, 'price'],
		[{ price: 0.5 }, 'price'],
		[{ earlyPrice: 20 }, 'earlyUntil', 'error_required'],
		[{ earlyUntil: '2027-02-01T00:00:00Z' }, 'earlyPrice', 'error_required'],
		[{ earlyPrice: 100, earlyUntil: '2027-02-01T00:00:00Z' }, 'earlyPrice'],
		[{ earlyPrice: 101, earlyUntil: '2027-02-01T00:00:00Z' }, 'earlyPrice'],
		[{ earlyPrice: 20, earlyUntil: '2027-02-02T00:00:01Z' }, 'earlyUntil'],
		[{ earlyPrice: 20, earlyUntil: sessionFields.startsAt }, 'earlyUntil'],
		[{ minAge: 5, maxAge: 2 }, 'maxAge'],
		[{ quota: 0 }, 'quota']
	] as const) {
		const response = await send('POST', event + '/ticket-types', { ...ticket, ...patch });
		expect(response.status).toBe(400);
		expect(await response.json()).toMatchObject({ fields: { [field]: code } });
	}
});

test('validates add-on money, stock and choices, and requires choices only for choice questions', async () => {
	const { event, send } = await setup();
	for (const [kind, input, field, code = 'error_invalid'] of [
		['add-ons', { ...addOn, price: -1 }, 'price'],
		['add-ons', { ...addOn, stock: 0 }, 'stock'],
		['add-ons', { ...addOn, choices: ['Small'] }, 'choices'],
		['add-ons', { ...addOn, choices: ['Small', ' Small '] }, 'choices'],
		['add-ons', { ...addOn, choices: ['Small', ' '] }, 'choices'],
		['add-ons', { ...addOn, choices: Array.from({ length: 21 }, (_, i) => String(i)) }, 'choices'],
		['questions', { ...question, kind: 'choice' }, 'choices', 'error_required'],
		['questions', { ...question, choices: ['Yes', 'No'] }, 'choices'],
		['questions', { ...question, kind: 'yes_no', choices: ['Yes', 'No'] }, 'choices']
	] as const) {
		const response = await send('POST', event + '/' + kind, input);
		expect(response.status).toBe(400);
		expect(await response.json()).toMatchObject({ fields: { [field]: code } });
	}
});

test.each([
	['sessions', 'event_session', sessionFields, 'name'],
	['ticket-types', 'ticket_type', ticket, 'name'],
	['add-ons', 'event_add_on', addOn, 'name'],
	['questions', 'event_question', question, 'label']
] as const)(
	'%s audit creation, changed fields and soft deletion',
	async (kind, entity, input, field) => {
		const { event, send, add } = await setup();
		const id = await add(kind, input);
		const sibling = await add(kind, { ...input, [field]: 'Sibling' });
		const path = 'event-parts/' + kind + '/' + id;
		expect((await send('PATCH', path, { ...input, [field]: 'Changed' })).status).toBe(200);
		expect((await send('DELETE', path)).status).toBe(200);
		const rows =
			await db.$client`select action, diff from audit_logs where entity_id = ${id} order by id`;
		expect(rows.map((row) => row.action)).toEqual(
			['created', 'updated', 'removed'].map((action) => entity + '.' + action)
		);
		expect(
			Object.values(rows[0].diff).every((value) => Object.keys(value as object).join() === 'after')
		).toBe(true);
		expect(rows[1].diff).toEqual({
			[field]: { before: (input as Record<string, unknown>)[field], after: 'Changed' }
		});
		expect(rows[2].diff).toEqual({ deletedAt: { before: null, after: expect.any(String) } });
		const detail = await (await send('GET', event)).json();
		const key = {
			sessions: 'sessions',
			'ticket-types': 'ticketTypes',
			'add-ons': 'addOns',
			questions: 'questions'
		}[kind];
		expect(detail[key]).toMatchObject([{ id: sibling, [field]: 'Sibling' }]);
	}
);

test('blocks foreign writes and reorder IDs, and persists a valid reorder', async () => {
	const { add, send, event } = await setup();
	const local = await add('ticket-types', ticket);
	const second = await add('ticket-types', { ...ticket, name: 'Second' });
	const branch = await otherBranch();
	const admin = await scheduleStaff(branch, 'East Admin', 'branch_admin');
	const foreignEvent = await admin.send('POST', 'events', { ...eventFields, branchId: branch });
	const foreignId = (await foreignEvent.json()).id;
	const foreignTicket = await admin.send('POST', 'events/' + foreignId + '/ticket-types', ticket);
	const foreign = (await foreignTicket.json()).id;
	const foreignPath = 'event-parts/ticket-types/' + foreign;
	expect((await send('PATCH', foreignPath, ticket)).status).toBe(404);
	expect((await send('DELETE', foreignPath)).status).toBe(404);
	const reorder = event + '/ticket-types/reorder';
	expect((await send('PUT', reorder, { ids: [local, foreign] })).status).toBe(404);
	expect((await send('PUT', reorder, { ids: [second, local] })).status).toBe(200);
	expect((await (await send('GET', event)).json()).ticketTypes).toMatchObject([
		{ id: second },
		{ id: local }
	]);
});

test('protects the last session and ticket type on published events', async () => {
	const { event, send, add } = await setup();
	const session = await add('sessions', sessionFields);
	const type = await add('ticket-types', ticket);
	expect((await send('POST', event + '/publish')).status).toBe(200);
	const response = await send('DELETE', 'event-parts/sessions/' + session);
	expect(response.status).toBe(400);
	expect(await response.json()).toMatchObject({ fields: { sessions: 'error_needs_session' } });
	const ticketResponse = await send('DELETE', 'event-parts/ticket-types/' + type);
	expect(ticketResponse.status).toBe(400);
	expect(await ticketResponse.json()).toMatchObject({
		fields: { ticketTypes: 'error_needs_ticket_type' }
	});
});
