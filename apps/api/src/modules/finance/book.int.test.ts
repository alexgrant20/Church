import { beforeEach, expect, test } from 'bun:test';
import { db } from '../../db/client';
import { auditLogs, settings } from '../../db/schema';
import { resetDb } from '../../db/test-setup';
import { otherBranch, request } from '../person/test-fixtures';
import { cookieFor, financeFixture, monthsAgo, today } from './test-fixtures';

beforeEach(resetDb);

test('every finance route refuses everyone but a superadmin', async () => {
	const { path, categories, expense, add, branchId } = await financeFixture();
	const entry = 'finance-entries/' + (await add(expense()));
	const version = { updatedAt: new Date().toISOString() };
	const routes: [string, string, unknown?][] = [
		['GET', path],
		['PUT', path, { firstMonth: monthsAgo(3), openingCash: 0, openingBank: 0 }],
		['GET', path + '/months/' + monthsAgo(0)],
		['POST', path + '/close', { month: monthsAgo(3) }],
		['POST', path + '/reopen', { month: monthsAgo(3) }],
		['GET', path + '/offerings/' + today()],
		['PUT', path + '/offerings/' + today(), { version: '0/', amounts: [] }],
		['GET', path + '/entries?month=' + monthsAgo(0)],
		['POST', path + '/entries', expense()],
		['PUT', entry, { ...expense(), ...version }],
		['DELETE', entry],
		['GET', entry + '/receipt'],
		['DELETE', entry + '/receipt'],
		['GET', 'finance-categories'],
		['POST', 'finance-categories', { kind: 'income', name: 'Other' }],
		['PATCH', 'finance-categories/' + categories.power, { archived: true }]
	];
	const cookies = await Promise.all([
		cookieFor(branchId, 'branch_admin'),
		cookieFor(branchId, 'pastor'),
		cookieFor(branchId, 'usher'),
		cookieFor(branchId)
	]);
	for (const [method, to, body] of routes) {
		for (const cookie of cookies)
			expect([method, to, (await request(method, to, cookie, body)).status]).toEqual([
				method,
				to,
				403
			]);
		expect((await request(method, to, '', body)).status).toBe(401);
	}
	const audits = await db.select({ type: auditLogs.entityType }).from(auditLogs);
	expect(audits.filter(({ type }) => type === 'finance_entry')).toHaveLength(1);
});

test('a cashbook keeps the currency its branch had when it started', async () => {
	const { ok, refused, send } = await financeFixture();
	const branchId = await otherBranch();
	const path = 'branches/' + branchId + '/finance';
	expect(await ok('GET', path)).toEqual({ book: null, currency: 'IDR', today: today() });
	await refused(send('GET', path + '/months/' + monthsAgo(0)), 404);
	await refused(send('GET', path + '/offerings/' + today()), 404);
	await refused(send('POST', path + '/entries', {}), 400);
	await db.insert(settings).values({ branchId, key: 'payments.currency', value: 'SGD' });
	const start = { firstMonth: monthsAgo(1), openingCash: 5, openingBank: 0 };
	await refused(send('PUT', path, { ...start, firstMonth: monthsAgo(-1) }), 400, {
		firstMonth: 'error_finance_future'
	});
	expect(await ok('PUT', path, start)).toMatchObject({ currency: 'SGD', book: start });
	await db.update(settings).set({ value: 'IDR' });
	expect(await ok('PUT', path, { ...start, openingCash: 7 })).toMatchObject({
		currency: 'SGD',
		book: { openingCash: 7, closedThrough: null }
	});
});

test('the start stays before the first entry and is fixed once a month is closed', async () => {
	const { path, ok, add, expense, refused, send } = await financeFixture();
	const start = (count: number) => ({
		firstMonth: monthsAgo(count),
		openingCash: 1000,
		openingBank: 5000
	});
	await add(expense({ date: monthsAgo(2) + '-10' }));
	await refused(send('PUT', path, start(1)), 400, { firstMonth: 'error_finance_has_entries' });
	await ok('PUT', path, start(2));
	await ok('POST', path + '/close', { month: monthsAgo(2) });
	const response = await send('PUT', path, start(3));
	expect([response.status, await response.json()]).toEqual([409, { code: 'error_finance_closed' }]);
});

test('category names are unique per kind until one is archived', async () => {
	const { categories, ok, refused, send } = await financeFixture();
	const taken = { name: 'error_finance_category_exists' };
	await refused(
		send('POST', 'finance-categories', { kind: 'expense', name: ' power ' }),
		400,
		taken
	);
	await ok('POST', 'finance-categories', { kind: 'income', name: 'Power' });
	const old = 'finance-categories/' + categories.power;
	expect(await ok('PATCH', old, { archived: true })).toMatchObject({ archived: true });
	const added = await ok('POST', 'finance-categories', { kind: 'expense', name: 'Power' });
	await refused(send('PATCH', old, { archived: false }), 400, taken);
	await ok('PATCH', 'finance-categories/' + added.id, { name: 'Electricity' });
	expect(await ok('PATCH', old, { archived: false })).toMatchObject({ archived: false });
	const { items } = await ok('GET', 'finance-categories');
	expect(items.map(({ name }: { name: string }) => name)).toEqual([
		'Main',
		'Building',
		'Donation',
		'Power',
		'Power',
		'Electricity'
	]);
});
