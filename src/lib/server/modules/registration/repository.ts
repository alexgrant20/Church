import { and, eq, inArray, isNull, or, sql, type SQL } from 'drizzle-orm';
import { db, type Transaction } from '$lib/server/db/client';
import {
	accounts,
	people,
	registrationConsents,
	registrations
} from '$lib/server/db/schema';

export async function insertRegistration(
	tx: Transaction,
	row: typeof registrations.$inferInsert
): Promise<string> {
	const [{ id }] = await tx.insert(registrations).values(row).returning({ id: registrations.id });
	return id;
}

export async function insertConsents(
	tx: Transaction,
	rows: (typeof registrationConsents.$inferInsert)[]
) {
	if (rows.length) await tx.insert(registrationConsents).values(rows);
}

type Keys = { nikHashes: string[]; emails: string[]; phones: string[] };

// One query for every submitted person; the caller groups the rows in memory.
export async function findMatchingMembers({ nikHashes, emails, phones }: Keys) {
	const any: SQL[] = [];
	if (nikHashes.length) any.push(inArray(people.nikHash, nikHashes));
	if (emails.length) any.push(inArray(sql`lower(${accounts.email})`, emails));
	if (phones.length) any.push(inArray(accounts.phone, phones));
	if (!any.length) return [];
	return db
		.select({
			id: people.id,
			nikHash: people.nikHash,
			locale: people.preferredLocale,
			email: accounts.email,
			phone: accounts.phone,
			activatedAt: accounts.activatedAt
		})
		.from(people)
		.leftJoin(accounts, eq(accounts.personId, people.id))
		.where(and(isNull(people.deletedAt), eq(people.isMember, true), or(...any)));
}
