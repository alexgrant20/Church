import { z } from 'zod';
import { branchUpdateInput } from './branch';

const date = z.iso.date('error_invalid');
const text = (max: number) =>
	z
		.string('error_invalid')
		.min(1, 'error_invalid')
		.max(max, 'error_invalid')
		.regex(/^[^\0]*$/, 'error_invalid');

const fields = z.object({
	title: text(200),
	body: text(20_000),
	eventDate: date.nullish(),
	linkUrl: text(500)
		.refine((value) => value.startsWith('https://') && URL.canParse(value), 'error_invalid')
		.nullish(),
	showFrom: date,
	showUntil: date,
	alsoBranchIds: z.array(z.uuid('error_invalid'), 'error_invalid').optional()
});

export const announcementInput = fields.refine(
	({ showFrom, showUntil }) =>
		showUntil >= showFrom && Date.parse(showUntil) - Date.parse(showFrom) <= 180 * 86_400_000,
	{ path: ['showUntil'], message: 'error_invalid' }
);

export const announcementPatch = fields.partial().extend({
	updatedAt: branchUpdateInput.shape.updatedAt
});

export const announcementQuery = z.object({
	cursor: z
		.string('error_invalid')
		.transform((value) => value.split('/'))
		.pipe(z.tuple([date, z.uuid('error_invalid')], 'error_invalid'))
		.optional(),
	limit: z.coerce
		.number('error_invalid')
		.int('error_invalid')
		.min(1, 'error_invalid')
		.max(100, 'error_invalid')
		.default(50)
});
