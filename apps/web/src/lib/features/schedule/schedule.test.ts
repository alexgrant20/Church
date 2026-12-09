import { expect, test } from 'bun:test';
import { gridSpeaker } from './grid-view';
import { gridRows } from './schedule';

test('grid speakers use only the photo URL provided by the API', () => {
	const speaker = { personId: 'speaker', fullName: 'Staff Speaker', photoUrl: null };
	expect(gridSpeaker(speaker)).toMatchObject({ photoUrl: null });
	expect(
		gridSpeaker({ ...speaker, photoUrl: '/api/people/speaker/photo?size=thumb' })
	).toMatchObject({ photoUrl: '/api/people/speaker/photo?size=thumb' });
});

test('groups branch-local dates and gives one-offs their own column', () => {
	const draft = {
		id: 'first',
		templateId: 'sunday-am',
		joint: false,
		startsAt: '2026-12-19T23:00:00Z'
	};
	const second = {
		...draft,
		id: 'second',
		templateId: 'sunday-pm',
		startsAt: '2026-12-20T08:00:00Z'
	};
	const oneOff = { ...draft, id: 'christmas', templateId: null, startsAt: '2026-12-24T09:00:00Z' };
	const outside = { ...draft, startsAt: '2026-12-12T23:00:00Z' };
	const rows = gridRows(
		[oneOff, second, draft, outside],
		'2026-12-19',
		'2026-12-26',
		'Asia/Jakarta'
	);
	expect(rows).toEqual([
		{
			date: '2026-12-20',
			cells: new Map([
				['sunday-am', draft],
				['sunday-pm', second]
			])
		},
		{ date: '2026-12-24', cells: new Map([['christmas', oneOff]]) }
	]);
});

test('a joint service and a moved occurrence never overwrite the template cell', () => {
	const base = { templateId: 'sunday', joint: false, startsAt: '2026-12-19T23:00:00Z' };
	const normal = { ...base, id: 'normal' };
	const moved = { ...base, id: 'moved', startsAt: '2026-12-20T02:00:00Z' };
	const joint = { ...base, id: 'joint', joint: true };
	const [row] = gridRows([normal, moved, joint], '2026-12-20', '2026-12-20', 'Asia/Jakarta');
	expect([...row.cells.keys()]).toEqual(['sunday', 'joint', 'moved']);
});
