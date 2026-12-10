import { createHash, randomUUID } from 'node:crypto';
import { expect, spyOn } from 'bun:test';
import { eq } from 'drizzle-orm';
import { db } from '../../../db/client';
import { auditLogs, bookings, payments } from '../../../db/schema';
import { request } from '../../person/test-fixtures';
import { startOnlinePayment } from '../pay-service';

export async function openOrder(id: string, who: Parameters<typeof startOnlinePayment>[1]) {
	const stub = spyOn(globalThis, 'fetch').mockResolvedValue(
		Response.json({
			token: 'snap',
			redirect_url: 'https://example.test/pay'
		})
	);
	try {
		await startOnlinePayment(id, who);
	} finally {
		stub.mockRestore();
	}
	const rows = await db
		.select()
		.from(payments)
		.where(eq(payments.bookingId, id))
		.orderBy(payments.id);
	return rows.at(-1)!;
}

export function notice(
	order: { id: string; amount: number },
	overrides: Record<string, string> = {}
) {
	const gross_amount = order.amount + '.00';
	const body = {
		order_id: order.id,
		gross_amount,
		currency: 'IDR',
		status_code: '200',
		transaction_status: 'settlement',
		transaction_id: randomUUID(),
		...overrides
	};
	return {
		...body,
		signature_key: createHash('sha512')
			.update(body.order_id + body.status_code + body.gross_amount + 'stub')
			.digest('hex')
	};
}

export async function notify(body: ReturnType<typeof notice>, verified: object = body) {
	const stub = spyOn(globalThis, 'fetch').mockResolvedValue(Response.json(verified));
	try {
		const response = await request('POST', 'payments/midtrans/notify', '', body);
		return { response, statusCalls: stub.mock.calls.slice() };
	} finally {
		stub.mockRestore();
	}
}

export async function paymentState(id: string, orderId: string) {
	const [booking] = await db.select().from(bookings).where(eq(bookings.id, id));
	const [payment] = await db.select().from(payments).where(eq(payments.id, orderId));
	return { booking, payment };
}

export function actions(action: string) {
	return db.select().from(auditLogs).where(eq(auditLogs.action, action));
}

export async function settle(order: { id: string; amount: number }) {
	const { response } = await notify(notice(order));
	expect(response.status).toBe(200);
}
