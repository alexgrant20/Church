import { z } from 'zod';

const timezones = new Set(Intl.supportedValuesOf('timeZone'));
const requiredText = (max: number) =>
	z.string('error_required').trim().min(1, 'error_required').max(max, 'error_invalid');

export const branchInput = z.object(
	{
		code: z.string('error_branch_code').regex(/^[A-Z]{2,8}$/, 'error_branch_code'),
		name: requiredText(255),
		addressLine: requiredText(500),
		city: requiredText(150),
		timezone: z.string('error_timezone').refine((zone) => timezones.has(zone), 'error_timezone')
	},
	'error_invalid'
);

export const branchUpdateInput = branchInput.omit({ code: true }).extend({
	updatedAt: z.iso.datetime({ offset: true, precision: 3, error: 'error_invalid' })
});

export const branchParams = z.object({ id: z.uuid('error_invalid') });
export const branchListQuery = z.object({
	cursor: z.uuid('error_invalid').optional(),
	limit: z.coerce.number('error_invalid').int('error_invalid').positive('error_invalid').default(50)
});
