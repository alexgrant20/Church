import { expect, test } from 'bun:test';
import { announcementInput } from './announcement';

const input = {
	title: 'Notice',
	body: '**News**',
	showFrom: '2027-01-01',
	showUntil: '2027-06-30'
};

test.each([
	[{ showUntil: '2026-12-31' }, 'showUntil'],
	[{ showUntil: '2027-07-01' }, 'showUntil'],
	[{ linkUrl: 'http://x' }, 'linkUrl']
])('rejects invalid announcement fields', (patch, field) => {
	const result = announcementInput.safeParse({ ...input, ...patch });
	expect(result.error?.issues).toContainEqual(
		expect.objectContaining({ path: [field], message: 'error_invalid' })
	);
});

test('accepts the 180-day boundary', () => {
	expect(announcementInput.safeParse(input).success).toBe(true);
});
