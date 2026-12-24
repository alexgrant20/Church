import { expect, test } from 'bun:test';
import { mailSubject } from '../kinds';
import { textsFor } from './index';

test('a language without texts counts as Indonesian', () => {
	for (const locale of ['zh-Hans', 'zh-Hant', null, undefined] as const)
		expect(textsFor(locale)).toBe(textsFor('id'));
	expect(textsFor('en')).not.toBe(textsFor('id'));
});

test('code emails in both languages', () => {
	const id = textsFor('id');
	const en = textsFor('en');
	expect(id.signInCode('123456')).toEqual({
		subject: 'Kode masuk GRII',
		body: 'Kode masuk Anda adalah 123456. Kode ini berlaku 5 menit.'
	});
	expect(id.passwordCode('123456')).toEqual({
		subject: 'Kode kata sandi GRII',
		body: 'Kode kata sandi Anda adalah 123456. Kode ini berlaku 5 menit.'
	});
	expect(id.emailCode('123456')).toEqual({
		subject: 'Kode email GRII',
		body: 'Kode Anda adalah 123456. Kode ini berlaku 5 menit.'
	});
	expect(en.signInCode('123456')).toEqual({
		subject: 'GRII sign-in code',
		body: 'Your sign-in code is 123456. It expires in 5 minutes.'
	});
	expect(en.passwordCode('123456')).toEqual({
		subject: 'GRII password code',
		body: 'Your password code is 123456. It expires in 5 minutes.'
	});
	expect(en.emailCode('123456')).toEqual({
		subject: 'GRII email code',
		body: 'Your code is 123456. It expires in 5 minutes.'
	});
});

const jakarta = 'Asia/Jakarta';
const sunday = {
	serviceId: 's',
	count: 1,
	startsAt: '2027-01-03T01:00:00Z',
	service: 'Ibadah Umum',
	branch: 'GRII Pusat',
	timezone: jakarta
};
const offer = {
	bookingId: 'b',
	event: 'Retret 2027',
	holdUntil: '2026-12-24T07:30:00Z',
	timezone: jakarta
};
const before = new Date('2026-12-24T07:29:59Z');
const after = new Date('2026-12-24T07:30:00Z');

test('bell lines in both languages', () => {
	const id = textsFor('id').lines;
	const en = textsFor('en').lines;
	const booking = { bookingId: 'b', event: 'Retret 2027' };
	const spot = 'GRII Pusat';
	const declined = { name: 'Maria', reason: 'Data kurang' };
	const lines = [
		[id.booking_confirmed(booking, before), 'Pendaftaran acara terkonfirmasi: Retret 2027', null],
		[en.booking_confirmed(booking, before), 'Booking confirmed: Retret 2027', null],
		[
			id.booking_offer(offer, before),
			'Tempat tersedia: Retret 2027',
			'Selesaikan sebelum Kam, 24 Des, 14:30.'
		],
		[
			en.booking_offer(offer, before),
			'A place is free: Retret 2027',
			'Complete it before Thu, 24 Dec, 14:30.'
		],
		[
			id.preaching_scheduled(sunday, before),
			'Anda dijadwalkan berkhotbah',
			'Min, 3 Jan, 08:00 · Ibadah Umum · ' + spot
		],
		[
			en.preaching_scheduled(sunday, before),
			'You are scheduled to preach',
			'Sun, 3 Jan, 08:00 · Ibadah Umum · ' + spot
		],
		[
			id.preaching_removed(sunday, before),
			'Anda tidak lagi dijadwalkan berkhotbah',
			'Min, 3 Jan, 08:00 · Ibadah Umum · ' + spot
		],
		[
			en.preaching_removed(sunday, before),
			'You are no longer scheduled to preach',
			'Sun, 3 Jan, 08:00 · Ibadah Umum · ' + spot
		],
		[id.addition_approved(declined, before), 'Penambahan anggota keluarga disetujui: Maria', null],
		[en.addition_approved(declined, before), 'Adding a family member was approved: Maria', null],
		[
			id.addition_declined(declined, before),
			'Penambahan anggota keluarga ditolak: Maria',
			'Alasan: Data kurang'
		],
		[
			en.addition_declined(declined, before),
			'Adding a family member was declined: Maria',
			'Reason: Data kurang'
		]
	] as const;
	for (const [line, title, detail] of lines) expect(line).toEqual({ title, detail });
});

test('the deadline of a free place goes once it has passed', () => {
	for (const locale of ['id', 'en'] as const)
		expect(textsFor(locale).lines.booking_offer(offer, after).detail).toBeNull();
});

test('several services published at once share one line', () => {
	const five = { ...sunday, count: 5 };
	expect(textsFor('id').lines.preaching_scheduled(five, before).detail).toBe(
		'5 ibadah, mulai Min, 3 Jan, 08:00'
	);
	expect(textsFor('en').lines.preaching_scheduled(five, before).detail).toBe(
		'5 services, starting Sun, 3 Jan, 08:00'
	);
});

test('a changed service shows only what moved', () => {
	const was = { startsAt: '2027-01-03T01:00:00Z', endsAt: '2027-01-03T02:30:00Z' };
	const move = (startsAt: string, endsAt: string, locale: 'id' | 'en' = 'id') =>
		textsFor(locale).lines.preaching_changed(
			{
				serviceId: 's',
				before: was,
				after: { startsAt, endsAt },
				branch: 'GRII Pusat',
				timezone: jakarta
			},
			before
		);
	expect(move('2027-01-03T03:00:00Z', '2027-01-03T04:30:00Z')).toEqual({
		title: 'Jadwal khotbah berubah',
		detail: 'Min, 3 Jan, 08:00 → 10:00 · GRII Pusat'
	});
	expect(move('2027-01-03T03:00:00Z', '2027-01-03T04:30:00Z', 'en')).toEqual({
		title: 'Your preaching schedule changed',
		detail: 'Sun, 3 Jan, 08:00 → 10:00 · GRII Pusat'
	});
	expect(move('2027-01-04T01:00:00Z', '2027-01-04T02:30:00Z').detail).toBe(
		'Min, 3 Jan, 08:00 → Sen, 4 Jan, 08:00 · GRII Pusat'
	);
	expect(move(was.startsAt, '2027-01-03T03:00:00Z').detail).toBe(
		'Min, 3 Jan, 08:00–09:30 → 08:00–10:00 · GRII Pusat'
	);
});

test('an email subject fits the outbox on one line', () => {
	expect(mailSubject('Retret\n 2027')).toBe('Retret 2027');
	expect([...mailSubject('😀'.repeat(300))]).toHaveLength(255);
});
