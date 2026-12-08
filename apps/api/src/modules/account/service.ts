import type { Tx } from '../../db/client';
import { recordAudit } from '../audit/record';
import { findEmailOwner, insertAccount } from './repository';

type AccountHolder = { id: string; email: string | null; homeBranchId: string };

// Every person with an email can log in; the account starts without a password.
export async function ensureAccount(tx: Tx, actorPersonId: string | null, person: AccountHolder) {
	if (!person.email) return;
	if (!(await insertAccount(tx, person.id))) return;
	await recordAudit(tx, {
		actorPersonId,
		action: 'account.created',
		entityType: 'account',
		entityId: person.id,
		branchId: person.homeBranchId,
		diff: {}
	});
}

export async function isEmailFree(email: string) {
	return !(await findEmailOwner(email));
}
