import { and, eq, inArray, isNull } from 'drizzle-orm';
import { db, type Tx } from '../../db/client';
import { accounts, people } from '../../db/schema';

export async function insertAccount(tx: Tx, personId: string) {
	const [created] = await tx
		.insert(accounts)
		.values({ personId })
		.onConflictDoNothing({ target: accounts.personId })
		.returning({ personId: accounts.personId });
	return created;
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
