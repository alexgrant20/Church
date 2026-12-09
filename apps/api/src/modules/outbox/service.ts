import { inTransaction, type Tx } from '../../db/client';
import { sendMail } from '../mail/send';
import { claimDue, insertMail, markFailed, markSent, type OutboxMessage } from './repository';
import { nextAttemptAt } from './schedule';

// Notices are written in the caller's transaction, so a failed send never undoes a decision.
export function enqueueMail(
	tx: Tx,
	...args: [messages: OutboxMessage[]] | [to: string | string[], subject: string, text: string]
) {
	if (args.length === 1) return insertMail(tx, args[0]);
	const [to, subject, body] = args;
	const addresses = Array.isArray(to) ? to : [to];
	return insertMail(
		tx,
		addresses.map((toEmail) => ({ toEmail, subject, body }))
	);
}

const lease = 10 * 60_000;

// Rows are claimed and marked in short transactions, so a slow SMTP server holds no locks.
export async function deliverDue(now: Date) {
	const leaseUntil = new Date(now.getTime() + lease);
	const rows = await inTransaction((tx) => claimDue(tx, now, 50, leaseUntil));
	const sent: string[] = [];
	const failed: { id: string; next: Date | null }[] = [];
	for (const row of rows) {
		try {
			await sendMail(row.toEmail, row.subject, row.body);
			sent.push(row.id);
		} catch {
			const next = nextAttemptAt(row.attempts + 1, row.createdAt, now);
			if (!next) console.error('Email outbox gave up on a message', { id: row.id });
			failed.push({ id: row.id, next });
		}
	}
	await inTransaction(async (tx) => {
		await markSent(tx, sent, now);
		await markFailed(tx, failed);
	});
	return { sent: sent.length, failed: failed.length };
}
