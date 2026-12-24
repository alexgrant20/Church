import { z } from 'zod';
import { refineIdentity } from './identity';
import { refineLocation } from './location';
import { personFields } from './person';

export const registrationPerson = personFields
	.extend({ isRegistrant: z.boolean('error_invalid') })
	.superRefine((value, ctx) => {
		refineIdentity(value, ctx, { required: true });
		refineLocation(value, ctx);
	});

export type RegistrationPerson = z.output<typeof registrationPerson>;

export type StoredRegistrationIdentity = {
	type: NonNullable<RegistrationPerson['identityType']>;
	cipher: string;
	hash: string;
	masked: string;
};

export type StoredRegistrationPerson = Omit<
	RegistrationPerson,
	'identityType' | 'identityNumber'
> & {
	identity: StoredRegistrationIdentity | null;
};

export type StoredRegistrationPayload = { people: StoredRegistrationPerson[] };

function issue(ctx: z.RefinementCtx, path: (string | number)[], message: string) {
	ctx.addIssue({ code: 'custom', path, message });
}

// Later copies of the same identity number or email are marked; the first stays clean.
function markRepeats(
	people: RegistrationPerson[],
	ctx: z.RefinementCtx,
	field: 'identityNumber' | 'email',
	key: (person: RegistrationPerson) => string | null | undefined
) {
	const seen = new Set<string>();
	people.forEach((person, index) => {
		const value = key(person);
		if (!value) return;
		if (seen.has(value)) issue(ctx, ['people', index, field], 'error_duplicate_in_form');
		seen.add(value);
	});
}

export function refineRegistrationPeople(people: RegistrationPerson[], ctx: z.RefinementCtx) {
	if (people.filter((person) => person.isRegistrant).length !== 1)
		issue(ctx, ['people'], 'error_one_registrant');
	const heads = people.flatMap((person, index) =>
		person.householdRelation === 'head' ? [index] : []
	);
	if (!heads.length) issue(ctx, ['people'], 'error_one_head');
	for (const index of heads.slice(1))
		issue(ctx, ['people', index, 'householdRelation'], 'error_one_head');
	markRepeats(
		people,
		ctx,
		'identityNumber',
		(p) => p.identityNumber && `${p.identityType}:${p.identityNumber}`
	);
	markRepeats(people, ctx, 'email', (p) => p.email);
}

export const registrationInput = z
	.object(
		{
			people: z
				.array(registrationPerson, 'error_invalid')
				.min(1, 'error_required')
				.max(20, 'error_invalid')
		},
		'error_invalid'
	)
	.superRefine(({ people }, ctx) => refineRegistrationPeople(people, ctx));

export type RegistrationInput = z.output<typeof registrationInput>;

export const approveInput = z.object({ householdId: z.uuid('error_invalid').nullable() });

export const declineInput = z.object({
	reason: z.string('error_required').trim().min(1, 'error_required').max(1000, 'error_invalid')
});

export const loginRequestInput = z.object({
	memberId: z
		.string('error_required')
		.trim()
		.toUpperCase()
		.regex(/^GRII-\d{6,}$/, 'error_invalid'),
	birthDate: z.iso.date('error_invalid')
});

export const registrationListQuery = z.object({
	cursor: z.uuid('error_invalid').optional(),
	branchId: z.uuid('error_invalid').optional(),
	limit: z.coerce
		.number('error_invalid')
		.int('error_invalid')
		.min(1, 'error_invalid')
		.max(100, 'error_invalid')
		.default(50)
});
export const pendingCountQuery = registrationListQuery.pick({ branchId: true });
