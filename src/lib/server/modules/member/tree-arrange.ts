export type TreeLink = { kind: 'parent' | 'spouse'; from: string; to: string; ended: boolean };
export type ArrangeInput = { id: string; birthDate: string; fullName: string };
type Cell = { generation: number; column: number };

const byAge = (a: ArrangeInput, b: ArrangeInput) =>
	a.birthDate.localeCompare(b.birthDate) || a.fullName.localeCompare(b.fullName);

function push<V>(map: Map<string, V[]>, key: string, value: V) {
	const list = map.get(key);
	if (list) list.push(value);
	else map.set(key, [value]);
}

// The first generation a person is reached with wins, so cycles and contradictory rows still end.
function generations(rootId: string, people: ArrangeInput[], links: TreeLink[]) {
	const next = new Map<string, { id: string; step: number }[]>();
	for (const l of links) {
		const step = l.kind === 'parent' ? 1 : 0;
		push(next, l.from, { id: l.to, step });
		push(next, l.to, { id: l.from, step: -step });
	}
	const gen = new Map([[rootId, 0]]);
	const queue = [rootId];
	for (let i = 0; i < queue.length; i++) {
		for (const n of next.get(queue[i]) ?? []) {
			if (gen.has(n.id)) continue;
			gen.set(n.id, gen.get(queue[i])! + n.step);
			queue.push(n.id);
		}
	}
	const own = people.map((p) => [p.id, gen.get(p.id) ?? 0] as const);
	const top = Math.min(...own.map(([, g]) => g));
	return new Map(own.map(([id, g]) => [id, g - top]));
}

// A person and every spouse in the same row, oldest first, so couples are drawn side by side.
function unitsOf(row: ArrangeInput[], links: TreeLink[]) {
	const inRow = new Map(row.map((p) => [p.id, p]));
	const partners = new Map<string, string[]>();
	for (const l of links) {
		if (l.kind !== 'spouse' || !inRow.has(l.from) || !inRow.has(l.to)) continue;
		push(partners, l.from, l.to);
		push(partners, l.to, l.from);
	}
	const seen = new Set<string>();
	const units: ArrangeInput[][] = [];
	for (const p of [...row].sort(byAge)) {
		if (seen.has(p.id)) continue;
		const unit: ArrangeInput[] = [];
		const stack = [p.id];
		while (stack.length) {
			const id = stack.pop()!;
			if (seen.has(id)) continue;
			seen.add(id);
			unit.push(inRow.get(id)!);
			stack.push(...(partners.get(id) ?? []));
		}
		units.push(unit.sort(byAge));
	}
	return units;
}

function placeRow(
	units: ArrangeInput[][],
	generation: number,
	parentsOf: Map<string, string[]>,
	placed: Map<string, Cell>
) {
	const preferred = (unit: ArrangeInput[]) => {
		const cols = unit
			.flatMap((p) => parentsOf.get(p.id) ?? [])
			.flatMap((id) => placed.get(id)?.column ?? []);
		return cols.length ? Math.floor(cols.reduce((a, b) => a + b, 0) / cols.length) : 0;
	};
	const ranked = units
		.map((unit) => ({ unit, pref: preferred(unit) }))
		.sort((a, b) => a.pref - b.pref || byAge(a.unit[0], b.unit[0]));
	let free = 0;
	for (const { unit, pref } of ranked) {
		let column = Math.max(pref, free);
		for (const p of unit) placed.set(p.id, { generation, column: column++ });
		free = column;
	}
}

export function arrangeTree(
	rootId: string,
	people: ArrangeInput[],
	links: TreeLink[]
): Map<string, Cell> {
	const gen = generations(rootId, people, links);
	const rows = new Map<string, ArrangeInput[]>();
	for (const p of people) push(rows, String(gen.get(p.id)), p);
	const parentsOf = new Map<string, string[]>();
	for (const l of links) if (l.kind === 'parent') push(parentsOf, l.to, l.from);
	const placed = new Map<string, Cell>();
	const order = [...rows.keys()].map(Number).sort((a, b) => a - b);
	for (const g of order) placeRow(unitsOf(rows.get(String(g))!, links), g, parentsOf, placed);
	return placed;
}
