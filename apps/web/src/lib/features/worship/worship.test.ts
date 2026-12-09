import { expect, test } from 'bun:test';
import { chooseBranch, chosenBranch, currentBranchCode } from './worship';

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
