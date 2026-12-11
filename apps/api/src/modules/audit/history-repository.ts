import { and, desc, eq, inArray, lt } from 'drizzle-orm';
import { db } from '../../db/client';
import { auditLogs, people } from '../../db/schema';
import type { Actor } from '../scope/actor';
import { getAccessibleBranchIds, getReadableBranchIds } from '../scope/scope';

export async function historyPage(
	actor: Actor,
	entityType: string,
	entityId: string,
	cursor: string | null,
	pageSize: number,
	action?: string
) {
	const accessible =
		entityType === 'person' || entityType === 'booking'
			? getReadableBranchIds(actor)
			: getAccessibleBranchIds(actor);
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
				action === undefined ? undefined : eq(auditLogs.action, action),
				accessible === 'all' ? undefined : inArray(auditLogs.branchId, accessible),
				cursor === null ? undefined : lt(auditLogs.id, cursor)
			)
		)
		.orderBy(desc(auditLogs.id))
		.limit(pageSize + 1);

	const items = rows.slice(0, pageSize);
	return { items, nextCursor: rows.length > pageSize ? items[pageSize - 1].id : null };
}
