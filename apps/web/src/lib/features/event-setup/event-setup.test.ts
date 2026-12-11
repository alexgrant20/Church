import { expect, test } from 'bun:test';
import { formatMoney } from '@grii/shared';
import { priceLabel } from './event-setup';
import { instant, localDateTime } from './event-fields';

test('a WITA event edited on a WIB device keeps its instant', () => {
	const previousZone = process.env.TZ;
	process.env.TZ = 'Asia/Jakarta';
	try {
		const original = '2027-07-11T21:00:00.000Z';
		const local = localDateTime(original, 'Asia/Makassar');
		expect(local).toBe('2027-07-12T05:00');
		expect(instant(local, 'Asia/Makassar')).toBe(original);
	} finally {
		if (previousZone === undefined) delete process.env.TZ;
		else process.env.TZ = previousZone;
	}
});

test('shows the WIB early price and 12 Jul deadline only before the deadline', () => {
	const ticket = { price: 1_900_000, earlyPrice: 1_500_000, earlyUntil: '2027-07-11T22:00:00Z' };
	expect(priceLabel(ticket, 'IDR', 'Asia/Jakarta', new Date('2027-07-11T12:00:00Z'))).toBe(
		formatMoney(1_500_000, 'IDR') + ' until 12 Jul'
	);
	expect(priceLabel(ticket, 'IDR', 'Asia/Jakarta', new Date(ticket.earlyUntil))).toBe(
		formatMoney(ticket.price, 'IDR')
	);
});
