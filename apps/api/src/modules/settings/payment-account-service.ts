import { z } from 'zod';
import type { Tx } from '../../db/client';
import { ValidationError } from '../../errors';
import { decryptValue, encryptValue } from '../../lib/crypto';
import { createdDiff, diffChanges } from '../audit/diff';
import { recordAudit } from '../audit/record';
import { getBranch } from '../branch/service';
import type { Actor } from '../scope/actor';
import { requireSuperadmin } from '../scope/scope';
import {
	deletePaymentAccount,
	findExactPaymentAccount,
	findPaymentAccount,
	findPaymentAccountById,
	insertPaymentAccount,
	paymentAccountExists,
	readPaymentAccounts
} from './payment-account-repository';
import { inTransaction, lockSetting } from './repository';

export const paymentAccountInput = z.object({
	branchId: z.uuid().nullable(),
	isProduction: z.boolean(),
	clientKey: z
		.string()
		.trim()
		.min(1, 'error_required')
		.max(200, 'error_invalid')
		.regex(/^[^\0]*$/, 'error_invalid'),
	serverKey: z
		.string()
		.trim()
		.refine((key) => key === '' || /^[\x21-\x7e]{5,200}$/.test(key), 'error_invalid')
		.optional()
});

const lockName = 'payment_accounts:midtrans:';

function publicAccount(account: {
	branchId: string | null;
	isProduction: boolean;
	clientKey: string;
	serverKeyLast4: string;
}) {
	const { branchId, isProduction, clientKey, serverKeyLast4 } = account;
	return { branchId, isProduction, clientKey, serverKeySet: true, serverKeyLast4 };
}

export async function listPaymentAccounts(actor: Actor) {
	requireSuperadmin(actor);
	return (await readPaymentAccounts()).map(publicAccount);
}

export function hasPaymentAccount(branchId: string) {
	return paymentAccountExists(branchId);
}

function resolvedAccount(row: Awaited<ReturnType<typeof findPaymentAccount>> | undefined) {
	if (!row) return null;
	const { id, isProduction, clientKey, serverKeyCipher } = row;
	return { id, isProduction, clientKey, serverKey: decryptValue(serverKeyCipher, 'secrets') };
}

export async function resolvePaymentAccount(branchId: string, tx?: Tx) {
	return resolvedAccount(await findPaymentAccount(branchId, tx));
}

export async function readPaymentAccountById(id: string, tx?: Tx) {
	return resolvedAccount(await findPaymentAccountById(id, tx));
}

export async function setPaymentAccount(actor: Actor, input: unknown) {
	requireSuperadmin(actor);
	const { branchId, serverKey, ...fields } = paymentAccountInput.parse(input);
	if (branchId) await getBranch(actor, branchId);
	return inTransaction(async (tx) => {
		await lockSetting(tx, lockName, branchId);
		const before = await findExactPaymentAccount(tx, branchId);
		const diff = before ? diffChanges(before, fields) : createdDiff(fields);
		if (before && !serverKey && !Object.keys(diff).length) return publicAccount(before);
		const serverKeyCipher = serverKey
			? encryptValue(serverKey, 'secrets')
			: before?.serverKeyCipher;
		const serverKeyLast4 = serverKey ? serverKey.slice(-4) : before?.serverKeyLast4;
		if (!serverKeyCipher || !serverKeyLast4)
			throw new ValidationError({ serverKey: 'error_required' });
		if (before) await deletePaymentAccount(tx, before.id);
		const row = await insertPaymentAccount(tx, {
			branchId,
			...fields,
			serverKeyCipher,
			serverKeyLast4
		});
		await recordAudit(tx, {
			actorPersonId: actor.personId,
			action: 'payment_account.set',
			entityType: 'payment_account',
			entityId: row.id,
			branchId,
			// The key itself never enters the audit log; its last 4 show a rotation.
			diff:
				serverKey && before
					? { ...diff, serverKeyLast4: { before: before.serverKeyLast4, after: serverKeyLast4 } }
					: diff
		});
		return publicAccount(row);
	});
}

export async function removePaymentAccount(actor: Actor, branchId: string | null) {
	requireSuperadmin(actor);
	if (branchId) await getBranch(actor, branchId);
	await inTransaction(async (tx) => {
		await lockSetting(tx, lockName, branchId);
		const before = await findExactPaymentAccount(tx, branchId);
		if (!before) return;
		await deletePaymentAccount(tx, before.id);
		await recordAudit(tx, {
			actorPersonId: actor.personId,
			action: 'payment_account.removed',
			entityType: 'payment_account',
			entityId: before.id,
			branchId,
			diff: diffChanges({ deletedAt: null }, { deletedAt: new Date() })
		});
	});
	return { ok: true };
}
