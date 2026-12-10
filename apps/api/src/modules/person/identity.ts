import { identityFields, maskIdentity, normalizeIdentity, refineIdentity } from '@grii/shared';
import { z } from 'zod';
import type { people } from '../../db/schema';
import { ValidationError } from '../../errors';
import { encryptValue, keyedHash } from '../../lib/crypto';

type IdentityType = NonNullable<(typeof people.$inferInsert)['identityType']>;
type IdentityInput = { identityType?: IdentityType | null; identityNumber?: string | null };
type StoredIdentity = Pick<
	typeof people.$inferInsert,
	'identityType' | 'identityCipher' | 'identityHash' | 'identityMasked'
>;
export type StoredPersonFields = Omit<typeof people.$inferInsert, 'householdId' | 'homeBranchId'>;

const clearedIdentity = {
	identityType: null,
	identityCipher: null,
	identityHash: null,
	identityMasked: null
};

const identityInput = z
	.object(identityFields)
	.superRefine((value, ctx) => refineIdentity(value, ctx, { required: false }));

function hashIdentity(type: IdentityType, number: string) {
	return keyedHash(`${type}:${normalizeIdentity(number)}`);
}

export function sealIdentity(type: IdentityType, number: string) {
	const normalized = normalizeIdentity(number);
	return {
		identityCipher: encryptValue(normalized, 'identity'),
		identityHash: hashIdentity(type, normalized),
		identityMasked: maskIdentity(type, normalized)
	};
}

export function sealPersonFields<T extends IdentityInput>({
	identityType,
	identityNumber,
	...fields
}: T) {
	const identity =
		identityType && identityNumber
			? { identityType, ...sealIdentity(identityType, identityNumber) }
			: clearedIdentity;
	return { ...fields, ...identity };
}

export function editIdentity<T extends IdentityInput>(
	{ identityType, identityNumber, ...fields }: T,
	before: Pick<StoredIdentity, 'identityType' | 'identityHash'>
): Omit<T, keyof IdentityInput> & Partial<StoredIdentity> {
	const type = identityType === undefined ? before.identityType : identityType;
	if (identityType === null && identityNumber === null)
		return before.identityType ? { ...fields, ...clearedIdentity } : fields;
	if (!identityNumber) {
		if (type !== before.identityType || identityNumber === null)
			throw new ValidationError({ identityNumber: 'error_required' });
		return fields;
	}
	identityInput.parse({ identityType: type, identityNumber });
	if (!type || before.identityHash?.equals(hashIdentity(type, identityNumber))) return fields;
	return { ...fields, identityType: type, ...sealIdentity(type, identityNumber) };
}
