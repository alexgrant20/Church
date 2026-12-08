import { inTransaction, type Tx } from '../../db/client';
import { sendMail } from '../mail/send';
import { claimDue, insertMail, markFailed, markSent } from './repository';
import { nextAttemptAt } from './schedule';

// Notices are written in the caller's transaction, so a failed send never undoes a decision.
export function enqueueMail(tx: Tx, to: string | string[], subject: string, text: string) {
	return insertMail(tx, Array.isArray(to) ? to : [to], subject, text);
}

export function deliverDue(now: Date) {
	return inTransaction(async (tx) => {
		const rows = await claimDue(tx, now, 50);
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
		await markSent(tx, sent, now);
		await markFailed(tx, failed);
		return { sent: sent.length, failed: failed.length };
	});
}
