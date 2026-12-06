import { z } from 'zod';
import { loginInput } from './auth';
import { branchParams, branchUpdateInput } from './branch';

const jakartaDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jakarta' });

const text = (max: number) =>
	z
		.string('error_required')
		.trim()
		.min(1, 'error_required')
		.max(max, 'error_invalid')
		.regex(/^[^\0]*$/, 'error_invalid');

export const personInput = z.object(
	{
		fullName: text(255),
		nickname: text(100).nullish(),
		sex: z.enum(['male', 'female'], 'error_invalid'),
		birthDate: z.iso
			.date('error_invalid')
			.refine(
				(date) => date >= '1900-01-01' && date <= jakartaDate.format(new Date()),
				'error_invalid'
			),
		phone: z
			.string('error_invalid')
			.trim()
			.transform((value) => value.replace(/^0/, '+62'))
			.pipe(z.e164('error_invalid'))
			.nullish(),
		email: loginInput.shape.email.nullish(),
		addressLine: text(500),
		city: text(150),
		householdRelation: z.enum(['head', 'spouse', 'child', 'other'], 'error_invalid')
	},
	'error_invalid'
);

export type PersonInput = z.output<typeof personInput>;
export const personUpdateInput = personInput.partial().extend({
	updatedAt: branchUpdateInput.shape.updatedAt
});
export const householdInput = z.object(
	{
		branchId: z.uuid('error_invalid'),
		people: z.array(personInput, 'error_invalid').min(1, 'error_required').max(20, 'error_invalid')
	},
	'error_invalid'
);
export const personParams = branchParams;
export const historyQuery = z.object({ cursor: z.uuid('error_invalid').optional() });
export const peopleListParams = z.object({
	q: z
		.string('error_invalid')
		.max(255, 'error_invalid')
		.regex(/^[^\0]*$/, 'error_invalid')
		.optional(),
	branchId: z.uuid('error_invalid').optional(),
	cursor: z.string('error_invalid').optional(),
	limit: z.coerce
		.number('error_invalid')
		.int('error_invalid')
		.min(1, 'error_invalid')
		.max(100, 'error_invalid')
		.default(50)
});

const cursorKey = z.tuple([
	z
		.string()
		.min(1)
		.max(255)
		.regex(/^[^\0]*$/),
	z.uuid()
]);
const peopleCursor = z.base64url('error_invalid').transform((cursor, ctx) => {
	try {
		const base64 = cursor.replace(/-/g, '+').replace(/_/g, '/');
		const binary = atob(base64);
		if (btoa(binary).replace(/=+$/, '') === base64) {
			const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
			const json = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
			return cursorKey.parse(JSON.parse(json));
		}
	} catch {
		// Encoding, JSON and tuple errors belong to the same form field.
	}
	ctx.addIssue({ code: 'custom', message: 'error_invalid' });
	return z.NEVER;
});

export const listQuery = peopleListParams.extend({ cursor: peopleCursor.optional() });
