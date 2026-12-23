import { expect, test } from 'bun:test';
import { bulletinWeek } from './bulletin-week';
import { chooseBranch, chosenBranch, churchReturn, currentBranchCode } from './worship';

test('the bulletin labels the date range sent by the server', () => {
	const label = bulletinWeek({ from: '2027-02-10', to: '2027-02-13' });
	expect(label).toMatch(/Wed,? 10 Feb/);
	expect(label).toMatch(/Sat,? 13 Feb/);
});

test('a guest stores only their branch code', () => {
	const values = new Map<string, string>();
	const storage = {
		getItem: (key: string) => values.get(key) ?? null,
		setItem: values.set.bind(values)
	};
	chooseBranch('PST', storage);
	expect(chosenBranch(storage)).toBe('PST');
	expect([...values]).toEqual([['grii.branch', 'PST']]);
	expect(currentBranchCode({ homeBranchCode: 'KBJ' }, storage)).toBe('KBJ');
});

test('choosing a church returns to the screen that asked, never to an outside address', () => {
	expect(churchReturn('/events')).toBe('/events');
	expect(churchReturn('//evil.example')).toBe('/');
	expect(churchReturn(null)).toBe('/');
});
