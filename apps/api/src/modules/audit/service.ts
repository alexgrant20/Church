import type { Actor } from '../scope/actor';
import { historyPage } from './history-repository';

export function listHistory(
	actor: Actor,
	entityType: string,
	entityId: string,
	cursor: string | null,
	limit = 50,
	action?: string
) {
	const pageSize = Math.min(100, Math.max(1, Math.trunc(limit) || 50));
	return historyPage(actor, entityType, entityId, cursor, pageSize, action);
}
