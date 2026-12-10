import { and, eq, isNull, or, sql } from 'drizzle-orm';
import { db, type Tx } from '../../db/client';
import { paymentAccounts } from '../../db/schema';

const publicColumns = {
	branchId: paymentAccounts.branchId,
	isProduction: paymentAccounts.isProduction,
	clientKey: paymentAccounts.clientKey,
	serverKeyLast4: paymentAccounts.serverKeyLast4
};
const resolvedColumns = {
	id: paymentAccounts.id,
	...publicColumns,
	serverKeyCipher: paymentAccounts.serverKeyCipher
};

function midtransAccounts() {
	return and(eq(paymentAccounts.provider, 'midtrans'), isNull(paymentAccounts.deletedAt));
}

function withFallback(branchId: string) {
	return and(
		midtransAccounts(),
		or(eq(paymentAccounts.branchId, branchId), isNull(paymentAccounts.branchId))
	);
}

export function readPaymentAccounts() {
	return db
		.select(publicColumns)
		.from(paymentAccounts)
		.where(midtransAccounts())
		.orderBy(sql`${paymentAccounts.branchId} nulls first`);
}

export async function findExactPaymentAccount(tx: Tx, branchId: string | null) {
	const [row] = await tx
		.select(resolvedColumns)
		.from(paymentAccounts)
		.where(
			and(
				midtransAccounts(),
				branchId === null
					? isNull(paymentAccounts.branchId)
					: eq(paymentAccounts.branchId, branchId)
			)
		);
	return row;
}

export async function findPaymentAccount(branchId: string) {
	const [row] = await db
		.select(resolvedColumns)
		.from(paymentAccounts)
		.where(withFallback(branchId))
		.orderBy(sql`${paymentAccounts.branchId} nulls last`)
		.limit(1);
	return row;
}

export async function paymentAccountExists(branchId: string) {
	const [row] = await db
		.select({ id: paymentAccounts.id })
		.from(paymentAccounts)
		.where(withFallback(branchId))
		.limit(1);
	return !!row;
}

export async function insertPaymentAccount(tx: Tx, account: typeof paymentAccounts.$inferInsert) {
	const [row] = await tx
		.insert(paymentAccounts)
		.values(account)
		.returning({
			id: paymentAccounts.id,
			...publicColumns
		});
	return row;
}

export function deletePaymentAccount(tx: Tx, id: string) {
	return tx
		.update(paymentAccounts)
		.set({ deletedAt: new Date() })
		.where(eq(paymentAccounts.id, id));
}
