import type { Tx } from '../../../db/client';
import { registrations } from '../../../db/schema';

export async function insertRegistration(tx: Tx, values: typeof registrations.$inferInsert) {
	const [row] = await tx.insert(registrations).values(values).returning({ id: registrations.id });
	return row;
}
