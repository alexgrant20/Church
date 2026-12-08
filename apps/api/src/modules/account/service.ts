import type { Tx } from '../../db/client';
import { diffChanges } from '../audit/diff';
import { recordAudit } from '../audit/record';
import { enqueueMail } from '../outbox/service';
import { endAllSessions } from '../auth/session/session';
import { findEmailOwner, insertAccount, suspendActive } from './repository';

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

export function inviteToSetPassword(tx: Tx, email: string) {
	return enqueueMail(
		tx,
		email,
		'Set your password',
		'An account was made for this email. Open the sign-in page, choose "Set or reset password" and enter this email to set your password.'
	);
}

export async function isEmailFree(email: string) {
	return !(await findEmailOwner(email));
}

// Removed people cannot sign in: their accounts stop and their sessions end at once.
export async function suspendAccounts(
	tx: Tx,
	actorPersonId: string,
	branchId: string,
	personIds: string[]
) {
	const suspended = await suspendActive(tx, personIds);
	await endAllSessions(tx, personIds);
	if (!suspended.length) return;
	const diff = diffChanges({ status: 'active' }, { status: 'suspended' });
	await recordAudit(
		tx,
		suspended.map(({ personId }) => ({
			actorPersonId,
			action: 'account.suspended',
			entityType: 'account',
			entityId: personId,
			branchId,
			diff
		}))
	);
}
