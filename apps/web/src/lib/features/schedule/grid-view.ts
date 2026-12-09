import { serviceDay } from '$lib/components/service-format';
import { columnKey, gridRows } from './schedule';
import type { GridService, PlanningRange } from './schedule-api';

export function gridSpeaker(speaker: GridService['speaker'], published: boolean) {
	if (!speaker) return null;
	return speaker.personId && speaker.fullName
		? {
				name: speaker.fullName,
				visiting: false,
				photoUrl: published
					? '/api/public/speakers/' + speaker.personId + '/photo'
					: '/api/people/' + speaker.personId + '/photo'
			}
		: speaker.visitingName
			? { name: speaker.visitingName, visiting: true }
			: null;
}

export function gridView(items: GridService[], { from, to }: PlanningRange, timezone: string) {
	const rows = gridRows(items, from, to, timezone);
	const representatives = new Map<string, GridService>();
	for (const { cells } of rows) {
		for (const [key, item] of cells) if (!representatives.has(key)) representatives.set(key, item);
	}
	function order(key: string, item: GridService) {
		return item.templateWeekday != null && key === columnKey(item) && !item.joint
			? `0-${item.templateWeekday}-${item.templateStartTime}`
			: '1-' + new Date(item.startsAt).toISOString();
	}
	const columns = Array.from(representatives, ([key, item]) => ({ key, item })).sort(
		(a, b) => order(a.key, a.item).localeCompare(order(b.key, b.item)) || a.key.localeCompare(b.key)
	);
	return {
		columns: columns.map(({ key, item }) => ({
			name: key === item.templateId ? (item.templateName ?? item.name) : item.name,
			detail: (key === item.templateId ? item.templateLocation : item.location) ?? undefined
		})),
		rows: rows.map(({ date, cells }) => ({
			date: serviceDay(date, 'UTC'),
			cells: columns.map(({ key }) => {
				const cell = cells.get(key);
				return cell
					? { ...cell, speaker: gridSpeaker(cell.speaker, cell.status === 'published') }
					: null;
			})
		})),
		at: (row: number, col: number) => rows[row]?.cells.get(columns[col]?.key)
	};
}
