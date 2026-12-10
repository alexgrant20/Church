import { and, eq, isNull, sql } from 'drizzle-orm';
import { db, type Tx } from '../../db/client';
import { payments } from '../../db/schema';

export type PaymentRow = typeof payments.$inferSelect;
const pendingMidtrans = sql`${payments.provider} = 'midtrans' and ${payments.status} = 'pending' and ${payments.deletedAt} is null`;

export async function findPayment(id: string, conn: Tx | typeof db = db) {
	const [row] = await conn
		.select()
		.from(payments)
		.where(and(eq(payments.id, id), isNull(payments.deletedAt)));
	return row;
}

export async function lockPayment(tx: Tx, bookingId: string, id: string) {
	const [row] = await tx
		.select()
		.from(payments)
		.where(and(eq(payments.id, id), eq(payments.bookingId, bookingId), isNull(payments.deletedAt)))
		.for('update');
	return row;
}

export async function openMidtransPayment(tx: Tx, bookingId: string) {
	const [row] = await tx
		.select()
		.from(payments)
		.where(and(eq(payments.bookingId, bookingId), pendingMidtrans))
		.for('update');
	return row;
}

export async function insertPayment(tx: Tx, input: typeof payments.$inferInsert) {
	const [row] = await tx.insert(payments).values(input).returning();
	return row;
}

export async function insertOpenMidtransPayment(tx: Tx, input: typeof payments.$inferInsert) {
	const [row] = await tx
		.insert(payments)
		.values(input)
		.onConflictDoNothing({ target: payments.bookingId, where: pendingMidtrans })
		.returning();
	return row;
}

export async function savePayment(tx: Tx, payment: PaymentRow, fields: Partial<PaymentRow>) {
	const [row] = await tx
		.update(payments)
		.set(fields)
		.where(and(eq(payments.id, payment.id), isNull(payments.deletedAt)))
		.returning();
	return row;
}
