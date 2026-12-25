import { beforeEach, expect, test } from 'bun:test';
import { isNull } from 'drizzle-orm';
import { db } from '../../db/client';
import { financeEntries } from '../../db/schema';
import { resetDb } from '../../db/test-setup';
import { otherBranch } from '../person/test-fixtures';
import { financeFixture, monthsAgo, today } from './test-fixtures';

beforeEach(resetDb);

type Fixture = Awaited<ReturnType<typeof financeFixture>>;
const liveEntries = () =>
	db
		.select()
		.from(financeEntries)
		.where(isNull(financeEntries.deletedAt))
		.orderBy(financeEntries.id);
const listOf = (f: Fixture, query = '') =>
	f.ok('GET', f.path + '/entries?month=' + monthsAgo(0) + query);

/** Rows that no list or day of the fixture's branch may show or change. */
async function addNoise(f: Fixture) {
	const east = 'branches/' + (await otherBranch()) + '/finance';
	await f.ok('PUT', east, { firstMonth: monthsAgo(3), openingCash: 0, openingBank: 0 });
	const amounts = [{ categoryId: f.categories.offering, cash: 9, bank: 9 }];
	const save = async (day: string) =>
		f.ok('PUT', day, { version: (await f.ok('GET', day)).version, amounts });
	await save(east + '/offerings/' + today());
	await f.ok('POST', east + '/entries', f.expense());
	await save(f.path + '/offerings/' + monthsAgo(1) + '-01');
	return (await liveEntries()).map(({ id }) => id);
}

test('saving a day of offerings twice corrects it instead of adding to it', async () => {
	const f = await financeFixture();
	const noise = await addNoise(f);
	const ownEntries = async () => (await liveEntries()).filter(({ id }) => !noise.includes(id));
	const day = f.path + '/offerings/' + today();
	const { offering, building } = f.categories;
	const empty = await f.ok('GET', day);
	expect(empty.items).toEqual([
		{ categoryId: offering, name: 'Main', archived: false, cash: null, bank: null },
		{ categoryId: building, name: 'Building', archived: false, cash: null, bank: null }
	]);
	const first = await f.ok('PUT', day, {
		version: empty.version,
		amounts: [
			{ categoryId: offering, cash: 300, bank: 200 },
			{ categoryId: building, cash: 50, bank: null }
		]
	});
	expect(await ownEntries()).toHaveLength(3);
	const stale = f.send('PUT', day, { version: empty.version, amounts: [] });
	await f.refused(stale, 409);
	const second = await f.ok('PUT', day, {
		version: first.version,
		amounts: [
			{ categoryId: offering, cash: 350, bank: 200 },
			{ categoryId: building, cash: null, bank: null }
		]
	});
	expect(second.items).toMatchObject([
		{ cash: 350, bank: 200 },
		{ cash: null, bank: null }
	]);
	expect(await liveEntries()).toHaveLength(noise.length + 2);
	expect((await ownEntries()).map(({ amount, place }) => [place, amount])).toEqual([
		['cash', 350],
		['bank', 200]
	]);
	expect(second.version).not.toBe(first.version);
});

test('two screens saving the same day at once keep one amount and tell the other', async () => {
	const f = await financeFixture();
	const day = f.path + '/offerings/' + today();
	const { version } = await f.ok('GET', day);
	const save = (cash: number) =>
		f.send('PUT', day, {
			version,
			amounts: [{ categoryId: f.categories.offering, cash, bank: null }]
		});
	const statuses = (await Promise.all([save(100), save(200)])).map(({ status }) => status);
	expect(statuses.sort()).toEqual([200, 409]);
	expect(await liveEntries()).toHaveLength(1);
});

test('an archived category stays on what already uses it and nowhere else', async () => {
	const f = await financeFixture();
	const day = f.path + '/offerings/' + today();
	const { offering, building, power, donation } = f.categories;
	const { version } = await f.ok('GET', day);
	const amounts = [{ categoryId: building, cash: 50, bank: null }];
	await f.ok('PUT', day, { version, amounts });
	const id = await f.add(f.expense());
	for (const category of [offering, building, power])
		await f.ok('PATCH', 'finance-categories/' + category, { archived: true });
	const saved = await f.ok('GET', day);
	expect(saved.items).toMatchObject([{ categoryId: building, archived: true, cash: 50 }]);
	await f.ok('PUT', day, { version: saved.version, amounts });
	await f.refused(
		f.send('PUT', day, {
			version: saved.version,
			amounts: [{ categoryId: offering, cash: 5, bank: null }]
		}),
		400
	);
	const [{ updatedAt }] = (await listOf(f, '&kind=expense')).items;
	await f.ok('PUT', 'finance-entries/' + id, { ...f.expense({ amount: 7 }), updatedAt });
	const category = { categoryId: 'error_invalid' };
	await f.refused(f.send('POST', f.path + '/entries', f.expense()), 400, category);
	await f.refused(
		f.send('POST', f.path + '/entries', f.expense({ categoryId: donation })),
		400,
		category
	);
});

test('no write reaches a closed month, the future or the time before the cashbook', async () => {
	const f = await financeFixture();
	const old = await f.add(f.expense({ date: monthsAgo(3) + '-05' }));
	const current = await f.add(f.expense());
	const version = async (id: string, month: number) =>
		(await f.ok('GET', f.path + '/entries?month=' + monthsAgo(month))).items.find(
			(item: { id: string }) => item.id === id
		).updatedAt;
	const oldVersion = await version(old, 3);
	const currentVersion = await version(current, 0);
	await f.ok('POST', f.path + '/close', { month: monthsAgo(3) });
	const closed = { date: 'error_finance_closed' };
	const inClosed = f.expense({ date: monthsAgo(3) + '-06' });
	await f.refused(f.send('POST', f.path + '/entries', inClosed), 400, closed);
	await f.refused(
		f.send('PUT', 'finance-entries/' + old, { ...f.expense(), updatedAt: oldVersion }),
		400,
		closed
	);
	await f.refused(
		f.send('PUT', 'finance-entries/' + current, { ...inClosed, updatedAt: currentVersion }),
		400,
		closed
	);
	await f.refused(f.send('DELETE', 'finance-entries/' + old), 400, closed);
	await f.refused(f.send('DELETE', 'finance-entries/' + old + '/receipt'), 400, closed);
	const day = f.path + '/offerings/' + monthsAgo(3) + '-06';
	const { version: dayVersion } = await f.ok('GET', day);
	await f.refused(f.send('PUT', day, { version: dayVersion, amounts: [] }), 400, closed);
	const later = f.expense({ date: monthsAgo(-1) + '-28' });
	await f.refused(f.send('POST', f.path + '/entries', later), 400, {
		date: 'error_finance_future'
	});
	const early = f.expense({ date: monthsAgo(4) + '-28' });
	await f.refused(f.send('POST', f.path + '/entries', early), 400, {
		date: 'error_finance_before_start'
	});
	expect(await liveEntries()).toHaveLength(2);
});

test('an entry is edited once per version, keeps its kind, and leaves the list when removed', async () => {
	const f = await financeFixture();
	await addNoise(f);
	const id = await f.add(f.expense({ note: 'October bill' }));
	const [{ updatedAt }] = (await listOf(f)).items;
	const to = 'finance-entries/' + id;
	await f.refused(
		f.send('PUT', to, {
			kind: 'income',
			date: today(),
			categoryId: f.categories.donation,
			amount: 1,
			place: 'cash',
			updatedAt
		}),
		400,
		{ kind: 'error_invalid' }
	);
	await f.ok('PUT', to, { ...f.expense({ amount: 250, place: 'midtrans' }), updatedAt });
	await f.refused(f.send('PUT', to, { ...f.expense(), updatedAt }), 409);
	expect((await listOf(f)).items).toMatchObject([
		{ id, amount: 250, place: 'midtrans', note: null, categoryName: 'Power', receiptId: null }
	]);
	await f.ok('DELETE', to);
	await f.refused(f.send('DELETE', to), 404);
	expect((await listOf(f)).items).toEqual([]);
});

test('the list goes newest day first across pages and filters by kind', async () => {
	const f = await financeFixture();
	const month = monthsAgo(1);
	const added: string[] = [];
	for (const day of ['-03', '-01', '-02', '-02'])
		added.push(await f.add(f.expense({ date: month + day })));
	await f.add({ kind: 'transfer', date: month + '-04', amount: 5, place: 'cash', toPlace: 'bank' });
	const page = (query: string) => f.ok('GET', f.path + '/entries?month=' + month + query);
	const first = await page('&kind=expense&limit=2');
	const second = await page('&kind=expense&limit=2&cursor=' + encodeURIComponent(first.nextCursor));
	expect([...first.items, ...second.items].map(({ id }: { id: string }) => id)).toEqual([
		added[0],
		added[3],
		added[2],
		added[1]
	]);
	expect(second.nextCursor).toBeNull();
	expect((await page('')).items[0]).toMatchObject({ kind: 'transfer', categoryName: null });
});
