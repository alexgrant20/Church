import { beforeEach, expect, test } from 'bun:test';
import { db } from '../../db/client';
import { resetDb } from '../../db/test-setup';
import { eventFields } from '../event/setup/test-fixtures';
import { financeFixture, monthsAgo, today } from '../finance/test-fixtures';
import { otherBranch } from '../person/test-fixtures';
import { oneOff } from '../schedule/test-fixtures';

beforeEach(resetDb);

/** `write` sends one request and expects exactly these kinds of audit rows, by this actor. */
async function setup() {
	const f = await financeFixture();
	const write = async (method: string, path: string, body: unknown, ...actions: string[]) => {
		await db.$client`truncate audit_logs`;
		const result = await f.ok(method, path, body);
		const rows = await db.$client`
			select distinct action, actor_person_id = ${f.personId} as own from audit_logs order by 1`;
		expect([method, path, rows.map((row) => ({ ...row }))]).toEqual([
			method,
			path,
			actions.map((action) => ({ action, own: true }))
		]);
		return result;
	};
	return { ...f, write, branch: 'branches/' + f.branchId };
}

test('every finance write is audited', async () => {
	const { path, categories, expense, ok, write } = await setup();
	const start = { firstMonth: monthsAgo(3), openingCash: 1, openingBank: 0 };
	await write('PUT', 'branches/' + (await otherBranch()) + '/finance', start, 'cashbook.started');
	await write('PUT', path, start, 'cashbook.updated');
	const month = { month: monthsAgo(3) };
	await write('POST', path + '/close', month, 'cashbook.closed');
	await write('POST', path + '/reopen', month, 'cashbook.reopened');

	const fields = { kind: 'income', name: 'Rent' };
	const added = await write('POST', 'finance-categories', fields, 'finance_category.created');
	const category = 'finance-categories/' + added.id;
	await write('PATCH', category, { archived: true }, 'finance_category.updated');

	const { id } = await write('POST', path + '/entries', expense(), 'finance_entry.created');
	const [{ updatedAt }] = (await ok('GET', path + '/entries?month=' + monthsAgo(0))).items;
	const entry = 'finance-entries/' + id;
	const changed = { ...expense({ amount: 5 }), updatedAt };
	await write('PUT', entry, changed, 'finance_entry.updated');
	await write('DELETE', entry, undefined, 'finance_entry.removed');

	const day = path + '/offerings/' + today();
	const save = async (cash: number | null, bank: number | null, ...actions: string[]) => {
		const { version } = await ok('GET', day);
		const amounts = [{ categoryId: categories.offering, cash, bank }];
		await write('PUT', day, { version, amounts }, ...actions);
	};
	await save(10, null, 'finance_entry.created');
	await save(20, null, 'finance_entry.updated');
	await save(null, 5, 'finance_entry.created', 'finance_entry.removed');
});

test('event changes, the order of its parts and its removal are audited', async () => {
	const { branchId, ok, write } = await setup();
	const { id } = await write('POST', 'events', { ...eventFields, branchId }, 'event.created');
	const event = 'events/' + id;
	await write('PATCH', event, { title: 'Camp' }, 'event.updated');
	const ids = [];
	for (const name of ['Adult', 'Child'])
		ids.unshift((await ok('POST', event + '/ticket-types', { name, price: 0 })).id);
	await write('PUT', event + '/ticket-types/reorder', { ids }, 'ticket_type.updated');
	await write('DELETE', event, undefined, 'event.removed');
});

test('service, template and draft changes are audited', async () => {
	const { branch, write } = await setup();
	const service = await write('POST', branch + '/services', oneOff, 'service.created');
	const path = 'services/' + service.id;
	const count = { count: 4 };
	await write('PUT', path + '/expected-walk-ins', count, 'service.expected_walk_ins_changed');
	await write('DELETE', path, undefined, 'service.removed');

	const fields = {
		name: 'Worship',
		weekday: 0,
		startTime: '08:00',
		durationMinutes: 90,
		language: 'en'
	};
	const created = ['service.created', 'service_template.created'];
	const { id } = await write('POST', branch + '/service-templates', fields, ...created);
	const template = 'service-templates/' + id;
	const updated = ['service.updated', 'service_template.updated'];
	await write('PATCH', template, { ...fields, startTime: '09:00' }, ...updated);
	const moved = ['service.created', 'service.removed', 'service_template.updated'];
	await write('PATCH', template, { ...fields, weekday: 3 }, ...moved);
	await write('DELETE', template, undefined, 'service.removed', 'service_template.removed');
});

test('setting and payment account changes are audited', async () => {
	const { branchId, write } = await setup();
	const query = '?branchId=' + branchId;
	const setting = 'settings/events.holdMinutes';
	await write('PUT', setting, { branchId, value: 20 }, 'setting.set');
	await write('DELETE', setting + query, undefined, 'setting.reset');
	const account = { branchId, isProduction: false, clientKey: 'client', serverKey: 'server-key' };
	await write('PUT', 'payment-accounts', account, 'payment_account.set');
	await write('DELETE', 'payment-accounts' + query, undefined, 'payment_account.removed');
});
