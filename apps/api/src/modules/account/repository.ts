import { and, eq, inArray, isNull } from 'drizzle-orm';
import type { Locale } from '@grii/shared';
import { db, type Tx } from '../../db/client';
import { accounts, people } from '../../db/schema';

export function insertAccount(tx: Tx, personIds: string[], locale?: Locale) {
	return tx
		.insert(accounts)
		.values(personIds.map((personId) => ({ personId, locale })))
		.onConflictDoNothing({ target: accounts.personId })
		.returning({ personId: accounts.personId });
}

export async function findEmailOwner(email: string) {
	const [owner] = await db
		.select({ id: people.id })
		.from(people)
		.where(and(eq(people.email, email), isNull(people.deletedAt)));
	return owner;
}

export function suspendActive(tx: Tx, personIds: string[]) {
	return tx
		.update(accounts)
		.set({ status: 'suspended' })
		.where(and(inArray(accounts.personId, personIds), eq(accounts.status, 'active')))
		.returning({ personId: accounts.personId });
}

export async function lockAccountLocale(tx: Tx, personId: string) {
	const [row] = await tx
		.select({ locale: accounts.locale, branchId: people.homeBranchId })
		.from(accounts)
		.innerJoin(people, eq(people.id, accounts.personId))
		.where(eq(accounts.personId, personId))
		.for('update', { of: accounts });
	return row;
}

export async function saveLocale(tx: Tx, personId: string, locale: Locale) {
	await tx.update(accounts).set({ locale }).where(eq(accounts.personId, personId));
}
