import { z } from 'zod';
import { loginInput } from './auth';
import { branchParams, branchUpdateInput } from './branch';
import { identityFields, jakartaToday, normalizeIdentity, refineIdentity } from './identity';
import { locationFields, refineLocation } from './location';

const text = (max: number) =>
	z
		.string('error_required')
		.trim()
		.min(1, 'error_required')
		.max(max, 'error_invalid')
		.regex(/^[^\0]*$/, 'error_invalid');

export const personFields = z.object(
	{
		fullName: text(255),
		nickname: text(100).nullish(),
		sex: z.enum(['male', 'female'], 'error_invalid'),
		birthDate: z.iso
			.date('error_invalid')
			.refine((date) => date >= '1900-01-01' && date <= jakartaToday(), 'error_invalid'),
		phone: z
			.string('error_invalid')
			.trim()
			.transform((value) => value.replace(/^0/, '+62'))
			.pipe(z.e164('error_invalid'))
			.nullish(),
		email: loginInput.shape.email.nullish(),
		addressLine: text(500),
		...identityFields,
		...locationFields,
		householdRelation: z.enum(['head', 'spouse', 'child', 'other'], 'error_invalid')
	},
	'error_invalid'
);

export const personInput = personFields.superRefine((value, ctx) => {
	refineIdentity(value, ctx, { required: true });
	refineLocation(value, ctx);
});

export type PersonInput = z.output<typeof personInput>;

const locationKeys = [
	'countryCode',
	'provinceCode',
	'cityCode',
	'provinceName',
	'cityName'
] as const;

// A partial edit that touches the address sends all of it, so the shape rule sees the whole address.
const updateFields = personFields
	.extend({ countryCode: locationFields.countryCode.unwrap() })
	.partial()
	.extend({ updatedAt: branchUpdateInput.shape.updatedAt });
type UpdateValue = Partial<z.output<typeof updateFields>>;

function refineUpdate(value: UpdateValue, ctx: z.RefinementCtx) {
	if (!locationKeys.some((key) => value[key] !== undefined)) return;
	if (!value.countryCode) {
		ctx.addIssue({ code: 'custom', path: ['countryCode'], message: 'error_required' });
		return;
	}
	refineLocation(value, ctx);
}

function fillAddress<T extends UpdateValue>(value: T): T {
	if (!value.countryCode) return value;
	const { provinceCode = null, cityCode = null, provinceName = null, cityName = null } = value;
	return { ...value, provinceCode, cityCode, provinceName, cityName };
}

export const personUpdateInput = updateFields
	.extend({
		identityNumber: z
			.string('error_invalid')
			.transform((value) => normalizeIdentity(value) || undefined)
			.nullish()
	})
	.superRefine((value, ctx) => {
		if (value.identityType && value.identityNumber) refineIdentity(value, ctx, { required: false });
		refineUpdate(value, ctx);
	})
	.transform(fillAddress);

// Members never change relation, birth date or email here; any other key is refused by name.
export const memberUpdateInput = updateFields
	.omit({ householdRelation: true, birthDate: true, email: true })
	.catchall(z.never('error_invalid'))
	.superRefine((value, ctx) => {
		refineIdentity(value, ctx, { required: false });
		refineUpdate(value, ctx);
	})
	.transform(fillAddress);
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
