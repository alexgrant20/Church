import { describe, it, expect } from 'vitest';
import { arrangeTree, type ArrangeInput, type TreeLink } from './tree-arrange';

const person = (id: string, birthDate = '1980-01-01'): ArrangeInput => ({
	id,
	birthDate,
	fullName: id
});
const parent = (from: string, to: string): TreeLink => ({ kind: 'parent', from, to, ended: false });
const spouse = (from: string, to: string): TreeLink => ({ kind: 'spouse', from, to, ended: false });

function cellsAreUnique(placed: Map<string, { generation: number; column: number }>) {
	const cells = [...placed.values()].map((p) => `${p.generation}:${p.column}`);
	return new Set(cells).size === cells.length;
}

describe('arrangeTree', () => {
	it('puts parents above and children below the root', () => {
		const people = ['grand', 'dad', 'root', 'kid'].map((id) => person(id));
		const links = [parent('grand', 'dad'), parent('dad', 'root'), parent('root', 'kid')];
		const placed = arrangeTree('root', people, links);
		expect(['grand', 'dad', 'root', 'kid'].map((id) => placed.get(id)!.generation)).toEqual([
			0, 1, 2, 3
		]);
	});

	it('keeps spouses side by side in one row', () => {
		const placed = arrangeTree('root', [person('root'), person('wife')], [spouse('root', 'wife')]);
		const [a, b] = [placed.get('root')!, placed.get('wife')!];
		expect(a.generation).toBe(b.generation);
		expect(Math.abs(a.column - b.column)).toBe(1);
	});

	it('places children under their parents', () => {
		const people = [
			person('gp', '1930-01-01'),
			person('uncle', '1950-01-01'),
			person('uncleWife', '1951-01-01'),
			person('aunt', '1952-01-01'),
			person('auntHusband', '1950-06-01'),
			person('dad', '1960-01-01'),
			person('mom', '1962-01-01'),
			person('root', '1990-01-01')
		];
		const links = [
			parent('gp', 'uncle'),
			parent('gp', 'aunt'),
			parent('gp', 'dad'),
			spouse('uncle', 'uncleWife'),
			spouse('aunt', 'auntHusband'),
			spouse('dad', 'mom'),
			parent('dad', 'root'),
			parent('mom', 'root')
		];
		const placed = arrangeTree('root', people, links);
		const parentCols = [placed.get('dad')!.column, placed.get('mom')!.column];
		expect(Math.min(...parentCols)).toBeGreaterThanOrEqual(4);
		expect(placed.get('root')!.column).toBeGreaterThanOrEqual(Math.min(...parentCols));
	});

	it('ends on a cycle through two marriages', () => {
		const people = ['a', 'b', 'c', 'd'].map((id) => person(id));
		const links = [spouse('a', 'b'), parent('a', 'c'), parent('b', 'd'), spouse('c', 'd')];
		const placed = arrangeTree('a', people, links);
		expect(placed.size).toBe(4);
		expect(placed.get('c')!.generation).toBe(placed.get('d')!.generation);
		expect(cellsAreUnique(placed)).toBe(true);
	});

	it('draws a couple once when the spouse row is listed both ways', () => {
		const people = [person('a'), person('b')];
		const placed = arrangeTree('a', people, [spouse('a', 'b'), spouse('b', 'a')]);
		expect(placed.size).toBe(2);
		expect(cellsAreUnique(placed)).toBe(true);
	});

	it('gives one row to a person whose parents disagree', () => {
		const people = ['x', 'y', 'z'].map((id) => person(id));
		const links = [parent('x', 'y'), parent('x', 'z'), parent('y', 'z')];
		const placed = arrangeTree('x', people, links);
		expect(placed.size).toBe(3);
		expect(cellsAreUnique(placed)).toBe(true);
	});

	it('never puts two people in one cell', () => {
		const people: ArrangeInput[] = [person('p0', '1900-01-01')];
		const links: TreeLink[] = [];
		for (let i = 1; i < 30; i++) {
			people.push(person(`p${i}`, `19${String(i + 10).padStart(2, '0')}-01-01`));
			links.push(
				i % 3 === 0 ? spouse(`p${i - 1}`, `p${i}`) : parent(`p${Math.floor(i / 2)}`, `p${i}`)
			);
		}
		const placed = arrangeTree('p0', people, links);
		expect(placed.size).toBe(30);
		expect(cellsAreUnique(placed)).toBe(true);
		expect(Math.min(...[...placed.values()].map((p) => p.generation))).toBe(0);
	});
});
