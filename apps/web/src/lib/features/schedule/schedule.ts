type GridEntry = {
	id: string;
	templateId: string | null;
	joint: boolean;
	startsAt: string | Date;
};

export function branchDate(value: string | Date, timeZone: string) {
	return new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeZone }).format(new Date(value));
}

export function addDays(date: string, days: number) {
	const value = new Date(date + 'T00:00:00Z');
	value.setUTCDate(value.getUTCDate() + days);
	return value.toISOString().slice(0, 10);
}

export function planningRange(timezone: string, offset: number) {
	const from = addDays(branchDate(new Date(), timezone), offset);
	return { from, to: addDays(from, 90) };
}

export function columnKey(service: GridEntry) {
	return service.joint ? service.id : (service.templateId ?? service.id);
}

export function gridRows<T extends GridEntry>(
	items: T[],
	from: string,
	to: string,
	timezone: string
) {
	const rows = new Map<string, Map<string, T>>();
	for (const item of [...items].sort((a, b) => +new Date(a.startsAt) - +new Date(b.startsAt))) {
		const date = branchDate(item.startsAt, timezone);
		if (date < from || date > to) continue;
		const cells = rows.get(date) ?? new Map<string, T>();
		const key = columnKey(item);
		cells.set(cells.has(key) ? item.id : key, item);
		rows.set(date, cells);
	}
	return Array.from(rows, ([date, cells]) => ({ date, cells }));
}
