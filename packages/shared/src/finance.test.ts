import { expect, test } from 'bun:test';
import { addMonths, financeEntryInput } from './finance';

test('months cross the end of a year both ways', () => {
	expect(addMonths('2026-12', 1)).toBe('2027-01');
	expect(addMonths('2027-01', -1)).toBe('2026-12');
	expect(addMonths('2026-03', -15)).toBe('2024-12');
});

test('money cannot move to the place it is in', () => {
	const move = { kind: 'transfer', date: '2026-12-20', amount: 5, place: 'cash' };
	expect(financeEntryInput.safeParse({ ...move, toPlace: 'bank' }).success).toBe(true);
	expect(financeEntryInput.safeParse({ ...move, toPlace: 'cash' }).error?.issues[0]).toMatchObject({
		path: ['toPlace'],
		message: 'error_finance_same_place'
	});
});
