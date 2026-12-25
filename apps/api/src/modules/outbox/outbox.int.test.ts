import { beforeEach, expect, spyOn, test } from 'bun:test';
import { db } from '../../db/client';
import { emailOutbox } from '../../db/schema';
import { resetDb } from '../../db/test-setup';
import { inviteToSetPassword } from '../account/service';
import * as mail from '../mail/send';
import { claimDue } from './repository';
import { deliverDue, enqueueMail } from './service';
import * as outbox from './service';

beforeEach(resetDb);

const later = (minutes: number) => new Date(Date.now() + minutes * 60_000);
const message = { toEmail: 'a@x.id', subject: 'Hello', body: 'Body' };

test('password invitations enqueue one batch of outbox messages', async () => {
	using enqueue = spyOn(outbox, 'enqueueMail');
	await db.transaction((tx) => inviteToSetPassword(tx, ['a@x.id', 'b@x.id'], 'id'));
	expect(enqueue).toHaveBeenCalledTimes(1);
	expect(enqueue.mock.calls[0].slice(1)).toEqual([
		[
			expect.objectContaining({
				toEmail: 'a@x.id',
				subject: 'Buat kata sandi Anda',
				body: expect.any(String)
			}),
			expect.objectContaining({
				toEmail: 'b@x.id',
				subject: 'Buat kata sandi Anda',
				body: expect.any(String)
			})
		]
	]);
	expect(await db.select().from(emailOutbox)).toHaveLength(2);
});

test('a failed send stays pending and is sent on a later run', async () => {
	await db.transaction((tx) => enqueueMail(tx, [message]));
	{
		using failing = spyOn(mail, 'sendMail').mockRejectedValue(new Error('SMTP said secret'));
		expect(await deliverDue(new Date())).toEqual({ sent: 0, failed: 1 });
		expect(failing).toHaveBeenCalledTimes(1);
	}
	const [row] = await db.select().from(emailOutbox);
	expect(row).toMatchObject({ status: 'pending', attempts: 1, lastError: 'delivery failed' });
	using sent = spyOn(mail, 'sendMail').mockResolvedValue();
	expect(await deliverDue(new Date())).toEqual({ sent: 0, failed: 0 });
	expect(await deliverDue(later(2))).toEqual({ sent: 1, failed: 0 });
	expect(sent).toHaveBeenCalledWith('a@x.id', 'Hello', 'Body');
	const [done] = await db.select().from(emailOutbox);
	expect(done.status).toBe('sent');
	expect(done.sentAt).toBeInstanceOf(Date);
	expect(await deliverDue(later(24 * 60))).toEqual({ sent: 0, failed: 0 });
});

test('two runs at once send a row once', async () => {
	await db.transaction((tx) => enqueueMail(tx, [message]));
	using sent = spyOn(mail, 'sendMail').mockResolvedValue();
	await Promise.all([deliverDue(new Date()), deliverDue(new Date())]);
	expect(sent).toHaveBeenCalledTimes(1);
});

test('a row is claimed and committed before its mail is sent', async () => {
	await db.transaction((tx) => enqueueMail(tx, [message]));
	const now = new Date();
	let seenWhileSending: Date | undefined;
	using sent = spyOn(mail, 'sendMail').mockImplementation(async () => {
		// Read on another connection: an open transaction would still show the old time.
		[{ nextAttemptAt: seenWhileSending }] = await db
			.select({ nextAttemptAt: emailOutbox.nextAttemptAt })
			.from(emailOutbox);
	});
	expect(await deliverDue(now)).toEqual({ sent: 1, failed: 0 });
	expect(sent).toHaveBeenCalledTimes(1);
	expect(seenWhileSending!.getTime()).toBeGreaterThan(now.getTime());
});

test('a row held by a run that died is sent once its lease ends', async () => {
	await db.transaction((tx) => enqueueMail(tx, [message]));
	const now = new Date();
	// A run that crashed after claiming leaves the row leased and unsent.
	await db.transaction((tx) => claimDue(tx, now, 50, later(10)));
	using sent = spyOn(mail, 'sendMail').mockResolvedValue();
	expect(await deliverDue(later(9))).toEqual({ sent: 0, failed: 0 });
	expect(await deliverDue(later(11))).toEqual({ sent: 1, failed: 0 });
	expect(sent).toHaveBeenCalledTimes(1);
});

test('a message that keeps failing is given up after three days', async () => {
	await db.transaction((tx) => enqueueMail(tx, [message]));
	using failing = spyOn(mail, 'sendMail').mockRejectedValue(new Error('Refused'));
	using logged = spyOn(console, 'error').mockImplementation(() => {});
	const threeDays = 3 * 24 * 60;
	await deliverDue(later(threeDays - 1));
	const [row] = await db.select().from(emailOutbox);
	expect(row).toMatchObject({ status: 'failed', attempts: 1 });
	expect(logged).toHaveBeenCalledTimes(1);
	expect(await deliverDue(later(2 * threeDays))).toEqual({ sent: 0, failed: 0 });
	expect(failing).toHaveBeenCalledTimes(1);
});
