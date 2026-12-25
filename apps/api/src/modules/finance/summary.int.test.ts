import { beforeEach, expect, test } from 'bun:test';
import { db, inTransaction } from '../../db/client';
import { events, payments } from '../../db/schema';
import { resetDb } from '../../db/test-setup';
import { pendingBooking } from '../payment/test-fixtures';
import { otherBranch } from '../person/test-fixtures';
import { lockBook, saveBook } from './book-repository';
import { financeFixture, monthsAgo } from './test-fixtures';

beforeEach(resetDb);

const zero = { opening: 0, in: 0, out: 0, moved: 0, closing: 0 };

async function withEvent() {
	const f = await financeFixture();
	const booking = await pendingBooking({
		admin: { actor: f.actor, branchId: f.branchId, personId: f.personId, cookie: f.cookie }
	});
	const pay = (fields: Partial<typeof payments.$inferInsert> & { at: string }) =>
		db.insert(payments).values({
			bookingId: booking.id,
			provider: 'counter',
			method: 'cash',
			amount: 100,
			status: 'paid',
			paidAt: new Date(fields.at),
			...fields
		});
	return { ...f, event: booking.event, pay };
}

test('balances carry over from month to month with every kind of money mixed', async () => {
	const f = await withEvent();
	const [first, second] = [monthsAgo(3), monthsAgo(2)];
	const { version } = await f.ok('GET', f.path + '/offerings/' + first + '-07');
	await f.ok('PUT', f.path + '/offerings/' + first + '-07', {
		version,
		amounts: [{ categoryId: f.categories.offering, cash: 300, bank: 200 }]
	});
	await f.add(f.expense({ date: first + '-08', amount: 2000 }));
	await f.pay({ at: first + '-10T03:00:00Z', provider: 'midtrans', method: 'gopay', amount: 900 });
	await f.pay({ at: first + '-10T03:00:00Z', amount: 40 });
	await f.pay({ at: first + '-10T03:00:00Z', method: 'qris', amount: 30 });
	await f.pay({ at: second + '-10T03:00:00Z', method: 'refund', amount: -50 });
	await f.add({
		kind: 'transfer',
		date: second + '-11',
		amount: 800,
		place: 'midtrans',
		toPlace: 'bank'
	});
	await f.add(f.expense({ date: second + '-11', amount: 10, place: 'midtrans' }));
	const east = await otherBranch();
	const eastPath = 'branches/' + east + '/finance';
	await f.ok('PUT', eastPath, { firstMonth: first, openingCash: 9, openingBank: 9 });
	await f.ok('POST', eastPath + '/entries', f.expense({ date: first + '-08', amount: 7 }));
	const eastDay = eastPath + '/offerings/' + first + '-07';
	await f.ok('PUT', eastDay, {
		version: (await f.ok('GET', eastDay)).version,
		amounts: [{ categoryId: f.categories.offering, cash: 8, bank: null }]
	});
	const eastEvent = await pendingBooking({ admin: { ...f, branchId: east } });
	await f.pay({ at: first + '-10T03:00:00Z', bookingId: eastEvent.id, amount: 6 });
	await f.ok(
		'DELETE',
		'finance-entries/' + (await f.add(f.expense({ date: first + '-08', amount: 5 })))
	);
	// Money already received still counts when the event is removed.
	await db.update(events).set({ deletedAt: new Date() });

	const one = await f.ok('GET', f.path + '/months/' + first);
	expect(one).toEqual({
		closed: false,
		canClose: true,
		canReopen: false,
		otherCurrency: false,
		places: {
			cash: { opening: 1000, in: 340, out: 2000, moved: 0, closing: -660 },
			bank: { opening: 5000, in: 230, out: 0, moved: 0, closing: 5230 },
			midtrans: { ...zero, in: 900, closing: 900 }
		},
		income: [{ id: f.categories.offering, name: 'Main', amount: 500 }],
		expenses: [{ id: f.categories.power, name: 'Power', amount: 2000 }],
		events: [{ id: f.event.id, name: 'Retreat', amount: 970 }]
	});
	const eastMonth = await f.ok('GET', eastPath + '/months/' + first);
	expect(eastMonth.places.cash).toEqual({ opening: 9, in: 14, out: 7, moved: 0, closing: 16 });
	const two = await f.ok('GET', f.path + '/months/' + second);
	expect(two).toMatchObject({
		places: {
			cash: { opening: -660, closing: -660 },
			bank: { opening: 5230, in: -50, moved: 800, closing: 5980 },
			midtrans: { opening: 900, out: 10, moved: -800, closing: 90 }
		},
		income: [],
		events: [{ amount: -50 }]
	});
	const three = await f.ok('GET', f.path + '/months/' + monthsAgo(1));
	for (const place of ['cash', 'bank', 'midtrans'])
		expect(three.places[place]).toMatchObject({
			opening: two.places[place].closing,
			closing: two.places[place].closing
		});
	await f.refused(f.send('GET', f.path + '/months/' + monthsAgo(4)), 404);
	await f.refused(f.send('GET', f.path + '/months/' + monthsAgo(-1)), 404);
});

test('event money follows the day at the branch, from the first month, once paid', async () => {
	const f = await withEvent();
	const start = Date.parse(monthsAgo(3) + '-01T00:00:00+07:00');
	const next = Date.parse(monthsAgo(2) + '-01T00:00:00+07:00');
	const at = (time: number) => new Date(time).toISOString();
	await f.pay({ at: at(start - 1), amount: 1 });
	await f.pay({ at: at(start), amount: 10 });
	await f.pay({ at: at(next - 1), amount: 100 });
	await f.pay({ at: at(next), amount: 1000 });
	await f.pay({ at: at(next), amount: 5000, status: 'failed' });
	const one = await f.ok('GET', f.path + '/months/' + monthsAgo(3));
	expect(one.places.cash).toMatchObject({ opening: 1000, in: 110 });
	const two = await f.ok('GET', f.path + '/months/' + monthsAgo(2));
	expect(two.places.cash).toMatchObject({ opening: 1110, in: 1000, closing: 2110 });
});

test('event money in another currency is left out and said so', async () => {
	const f = await withEvent();
	await db.update(events).set({ currency: 'SGD' });
	await f.pay({ at: monthsAgo(2) + '-10T03:00:00Z' });
	const month = (count: number) => f.ok('GET', f.path + '/months/' + monthsAgo(count));
	expect(await month(2)).toMatchObject({
		otherCurrency: true,
		events: [],
		places: { cash: { opening: 1000, closing: 1000 } }
	});
	expect(await month(1)).toMatchObject({ otherCurrency: false });
});

test('months close in order once they have ended and reopen from the latest', async () => {
	const f = await financeFixture();
	const close = (count: number) => f.send('POST', f.path + '/close', { month: monthsAgo(count) });
	const reopen = (count: number) => f.send('POST', f.path + '/reopen', { month: monthsAgo(count) });
	await f.refused(close(2), 409);
	await f.refused(reopen(3), 409);
	for (const count of [3, 2, 1]) await f.refused(close(count), 200);
	await f.refused(close(1), 409);
	await f.refused(close(0), 409);
	await f.refused(reopen(2), 409);
	expect(await f.ok('GET', f.path + '/months/' + monthsAgo(1))).toMatchObject({
		closed: true,
		canClose: false,
		canReopen: true
	});
	for (const count of [1, 2, 3]) await f.refused(reopen(count), 200);
	expect((await f.ok('GET', f.path)).book.closedThrough).toBeNull();
	await f.add(f.expense({ date: monthsAgo(1) + '-01' }));
});

test('an entry waits for a close that is under way and is then refused', async () => {
	const f = await financeFixture();
	const month = monthsAgo(3);
	const [response] = await inTransaction(async (tx) => {
		await lockBook(tx, f.branchId);
		const saving = f.send('POST', f.path + '/entries', f.expense({ date: month + '-05' }));
		expect(await Promise.race([saving, Bun.sleep(300)])).toBeUndefined();
		await saveBook(tx, f.branchId, { closedThrough: month });
		// Wrapped, since a bare promise would be awaited before the lock is released.
		return [saving];
	});
	await f.refused(response, 400, { date: 'error_finance_closed' });
});
