import { isDeepStrictEqual } from 'node:util';

const omittedFields = new Set([
	'createdAt',
	'updatedAt',
	'password',
	'passwordHash',
	'otpCode',
	'codeHash',
	'challengeHash',
	'token',
	'sessionToken',
	'challengeToken'
]);

export function auditableEntries(fields: object): [string, unknown][] {
	return Object.entries(fields).filter(
		([field, value]) => value !== undefined && !omittedFields.has(field)
	);
}

const identityKeys = [
	'identityType',
	'identityNumber',
	'identityCipher',
	'identityHash',
	'identityMasked'
];

// Identity material is restricted to the register, so audit rows record only that it changed.
function redactIdentity<T>(diff: Record<string, T>): Record<string, T | { changed: true }> {
	if (!identityKeys.some((key) => key in diff)) return diff;
	const rest = Object.fromEntries(
		Object.entries(diff).filter(([key]) => !identityKeys.includes(key))
	);
	return { ...rest, identityNumber: { changed: true as const } };
}

export function diffChanges(before: Record<string, unknown>, after: Record<string, unknown>) {
	const changes: Record<string, { before: unknown; after: unknown }> = {};
	for (const [field, value] of auditableEntries(after)) {
		if (!isDeepStrictEqual(before[field], value)) {
			changes[field] = { before: before[field], after: value };
		}
	}
	return redactIdentity(changes);
}

export function createdDiff(after: Record<string, unknown>) {
	const created = Object.fromEntries(
		auditableEntries(after)
			.filter(([field, value]) => !identityKeys.includes(field) || value !== null)
			.map(([field, value]) => [field, { after: value }])
	);
	return redactIdentity(created);
}
