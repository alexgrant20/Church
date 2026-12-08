import { and, eq, inArray, isNull } from 'drizzle-orm';
import { db, type Tx } from '../../db/client';
import { accounts, people } from '../../db/schema';

export function insertAccount(tx: Tx, personIds: string[]) {
	return tx
		.insert(accounts)
		.values(personIds.map((personId) => ({ personId })))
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
