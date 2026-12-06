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

export function diffChanges(before: Record<string, unknown>, after: Record<string, unknown>) {
	const changes: Record<string, { before: unknown; after: unknown }> = {};
	for (const [field, value] of auditableEntries(after)) {
		if (!isDeepStrictEqual(before[field], value)) {
			changes[field] = { before: before[field], after: value };
		}
	}
	return changes;
}

export function createdDiff(after: Record<string, unknown>): Record<string, { after: unknown }> {
	return Object.fromEntries(
		auditableEntries(after).map(([field, value]) => [field, { after: value }])
	);
}
