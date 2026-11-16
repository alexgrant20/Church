import { auditLogs } from '$lib/server/db/schema/audit';
import type { Transaction } from '$lib/server/db/client';

export async function insertAuditRows(tx: Transaction, rows: (typeof auditLogs.$inferInsert)[]) {
	await tx.insert(auditLogs).values(rows);
}
