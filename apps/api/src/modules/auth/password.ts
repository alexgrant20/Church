import { randomBytes } from 'node:crypto';

export function hashPassword(password: string) {
	return Bun.password.hash(password, 'argon2id');
}

// Unknown and ineligible accounts must also pay the password verification cost.
const dummyHash = hashPassword(randomBytes(32).toString('hex'));

export async function verifyPassword(password: string, storedHash: string | null | undefined) {
	const matches = await Bun.password.verify(password, storedHash ?? (await dummyHash));
	return Boolean(storedHash) && matches;
}
