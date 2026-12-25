import type { Tx } from '../../db/client';
import { recordAudit } from '../audit/record';
import type { Actor } from '../scope/actor';

type FinanceChange = {
	entity: 'cashbook' | 'finance_category' | 'finance_entry';
	id: string;
	branchId: string | null;
	action: string;
	diff: object;
};

export function auditFinance(tx: Tx, actor: Actor, changes: FinanceChange[]) {
	return recordAudit(
		tx,
		changes.map(({ entity, id, branchId, action, diff }) => ({
			actorPersonId: actor.personId,
			action: entity + '.' + action,
			entityType: entity,
			entityId: id,
			branchId,
			diff
		}))
	);
}
