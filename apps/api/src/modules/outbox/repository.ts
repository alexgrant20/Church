import { and, eq, inArray, lt, lte, sql } from 'drizzle-orm';
import { db, type Tx } from '../../db/client';
import { emailOutbox } from '../../db/schema';

export type OutboxMessage = Pick<typeof emailOutbox.$inferInsert, 'toEmail' | 'subject' | 'body'>;

export async function insertMail(tx: Tx, messages: OutboxMessage[]) {
	if (messages.length) await tx.insert(emailOutbox).values(messages);
}

// The lease pushes the next attempt out, so a crash mid-send retries once it ends.
export async function claimDue(tx: Tx, now: Date, limit: number, leaseUntil: Date) {
	// Concurrent runs skip rows another run is claiming.
	const rows = await tx
		.select()
		.from(emailOutbox)
		.where(and(eq(emailOutbox.status, 'pending'), lte(emailOutbox.nextAttemptAt, now)))
		.orderBy(emailOutbox.nextAttemptAt)
		.limit(limit)
		.for('update', { skipLocked: true });
	if (rows.length)
		await tx
			.update(emailOutbox)
			.set({ nextAttemptAt: leaseUntil })
			.where(
				inArray(
					emailOutbox.id,
					rows.map((row) => row.id)
				)
			);
	return rows;
}

export async function markSent(tx: Tx, ids: string[], sentAt: Date) {
	if (!ids.length) return;
	await tx
		.update(emailOutbox)
		.set({ status: 'sent', sentAt, attempts: sql`${emailOutbox.attempts} + 1` })
		.where(inArray(emailOutbox.id, ids));
}

export async function markFailed(tx: Tx, failures: { id: string; next: Date | null }[]) {
	if (!failures.length) return;
	const rows = JSON.stringify(failures);
	await tx.execute(sql`
		update email_outbox set
			attempts = attempts + 1,
			last_error = 'delivery failed',
			status = case when v.next is null then 'failed'::outbox_status else 'pending'::outbox_status end,
			next_attempt_at = coalesce(v.next, next_attempt_at)
		from jsonb_to_recordset(${rows}::jsonb) as v(id uuid, next timestamptz)
		where email_outbox.id = v.id
	`);
}

export async function purgeSentMail(cutoff: Date) {
	await db
		.delete(emailOutbox)
		.where(and(eq(emailOutbox.status, 'sent'), lt(emailOutbox.sentAt, cutoff)));
}
