import { sql, type SQL } from 'drizzle-orm';
import type { Tx } from '../../db/client';
import { auditLogs } from '../../db/schema/audit';
import { auditableEntries } from './diff';

type AuditEntry = {
	actorPersonId: string | null;
	action: string;
	entityType: string;
	entityId: string;
	branchId: string | null;
	diff: object;
};

function auditValues(entry: AuditEntry) {
	// A branch code is public. The code submitted for authentication is an OTP.
	const fields = auditableEntries(entry.diff).filter(
		([field]) => field !== 'code' || entry.entityType === 'branch'
	);
	return { ...entry, diff: Object.fromEntries(fields) };
}

export async function recordAudit(
	tx: Tx,
	entries: AuditEntry | AuditEntry[],
	changes: SQL[] = []
): Promise<void> {
	const audit = tx
		.insert(auditLogs)
		.values((Array.isArray(entries) ? entries : [entries]).map(auditValues));
	if (!changes.length) {
		await audit;
		return;
	}
	await tx.execute(sql`with ${sql.join(changes, sql`, `)}, audit as (${audit.getSQL()}) select 1`);
}
