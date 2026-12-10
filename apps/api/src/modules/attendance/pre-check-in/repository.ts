import { and, eq, inArray, isNull } from 'drizzle-orm';
import { db, type Tx } from '../../../db/client';
import { households, people, preCheckIns } from '../../../db/schema';

export async function lockMemberHousehold(tx: Tx, personId: string) {
	// Replacements from two members of the same household must see each other's picks.
	const [row] = await tx
		.select({ id: households.id })
		.from(households)
		.innerJoin(people, eq(people.householdId, households.id))
		.where(and(eq(people.id, personId), isNull(people.deletedAt), isNull(households.deletedAt)))
		.for('update', { of: households });
	return row;
}

function livePicks(serviceId: string, personIds: string[]) {
	return and(
		eq(preCheckIns.serviceId, serviceId),
		inArray(preCheckIns.personId, personIds),
		isNull(preCheckIns.deletedAt)
	);
}

export function picksForService(serviceId: string, personIds: string[], tx?: Tx) {
	return (tx ?? db)
		.select({ personId: preCheckIns.personId })
		.from(preCheckIns)
		.where(livePicks(serviceId, personIds))
		.orderBy(preCheckIns.personId);
}

export function removePicks(tx: Tx, serviceId: string, personIds: string[], deletedAt: Date) {
	return tx
		.update(preCheckIns)
		.set({ deletedAt })
		.where(livePicks(serviceId, personIds))
		.returning({ id: preCheckIns.id });
}

export function insertPicks(tx: Tx, serviceId: string, personIds: string[], byPersonId: string) {
	return tx
		.insert(preCheckIns)
		.values(personIds.map((personId) => ({ serviceId, personId, byPersonId })))
		.returning({ id: preCheckIns.id, personId: preCheckIns.personId });
}
