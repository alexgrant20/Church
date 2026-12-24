import { localeInput, type Locale } from '@grii/shared';
import { inTransaction, type Tx } from '../../db/client';
import { diffChanges } from '../audit/diff';
import { recordAudit } from '../audit/record';
import { textsFor } from '../notification/texts';
import { enqueueMail } from '../outbox/service';
import { endAllSessions } from '../auth/session/session';
import type { Actor } from '../scope/actor';
import {
	findEmailOwner,
	insertAccount,
	lockAccountLocale,
	saveLocale,
	suspendActive
} from './repository';

type AccountHolder = { id: string; email: string | null; homeBranchId: string };

// Every person with an email can log in; the account starts without a password.
// An account that already exists keeps its own language.
export async function ensureAccount(
	tx: Tx,
	actorPersonId: string | null,
	holders: AccountHolder | AccountHolder[],
	locale?: Locale
) {
	const withEmail = (Array.isArray(holders) ? holders : [holders]).filter((p) => p.email);
	if (!withEmail.length) return;
	const created = new Set(
		(
			await insertAccount(
				tx,
				withEmail.map((p) => p.id),
				locale
			)
		).map((row) => row.personId)
	);
	const entries = withEmail
		.filter((person) => created.has(person.id))
		.map((person) => ({
			actorPersonId,
			action: 'account.created',
			entityType: 'account',
			entityId: person.id,
			branchId: person.homeBranchId,
			diff: {}
		}));
	if (entries.length) await recordAudit(tx, entries);
}

export function inviteToSetPassword(tx: Tx, emails: string | string[], locale: Locale) {
	const addresses = Array.isArray(emails) ? emails : [emails];
	return enqueueMail(
		tx,
		addresses.map((toEmail) => ({ toEmail, ...textsFor(locale).setPassword() }))
	);
}

export function setMyLocale({ personId }: Actor, input: unknown) {
	const { locale } = localeInput.parse(input);
	return inTransaction(async (tx) => {
		const before = await lockAccountLocale(tx, personId);
		if (before.locale !== locale) {
			await saveLocale(tx, personId, locale);
			await recordAudit(tx, {
				actorPersonId: personId,
				action: 'account.locale_changed',
				entityType: 'account',
				entityId: personId,
				branchId: before.branchId,
				diff: diffChanges({ locale: before.locale }, { locale })
			});
		}
		return { locale };
	});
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
