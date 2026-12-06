import { and, desc, eq, inArray, lt } from 'drizzle-orm';
import { db } from '../../db/client';
import { auditLogs, people } from '../../db/schema';
import type { Actor } from '../scope/actor';
import { getAccessibleBranchIds } from '../scope/scope';

export async function listHistory(
	actor: Actor,
	entityType: string,
	entityId: string,
	cursor: string | null,
	limit = 50
) {
	const accessible = getAccessibleBranchIds(actor);
	const pageSize = Math.min(100, Math.max(1, Math.trunc(limit) || 50));
	const rows = await db
		.select({
			id: auditLogs.id,
			action: auditLogs.action,
			diff: auditLogs.diff,
			createdAt: auditLogs.createdAt,
			actorName: people.fullName
		})
		.from(auditLogs)
		.leftJoin(people, eq(people.id, auditLogs.actorPersonId))
		.where(
			and(
				eq(auditLogs.entityType, entityType),
				eq(auditLogs.entityId, entityId),
				accessible === 'all' ? undefined : inArray(auditLogs.branchId, accessible),
				cursor === null ? undefined : lt(auditLogs.id, cursor)
			)
		)
		.orderBy(desc(auditLogs.id))
		.limit(pageSize + 1);

	const items = rows.slice(0, pageSize);
	return { items, nextCursor: rows.length > pageSize ? items[pageSize - 1].id : null };
}
