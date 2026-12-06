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

export async function recordAudit(tx: Tx, entry: AuditEntry): Promise<void> {
	// A branch code is public. The code submitted for authentication is an OTP.
	const fields = auditableEntries(entry.diff).filter(
		([field]) => field !== 'code' || entry.entityType === 'branch'
	);
	await tx.insert(auditLogs).values({ ...entry, diff: Object.fromEntries(fields) });
}
