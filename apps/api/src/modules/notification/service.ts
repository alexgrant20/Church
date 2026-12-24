import type { Locale } from '@grii/shared';
import type { Tx } from '../../db/client';
import { NotFoundError } from '../../errors';
import { enqueueMail } from '../outbox/service';
import type { Actor } from '../scope/actor';
import type { Notification } from './kinds';
import { lineFor, mailSubject } from './line';
import {
	countUnread,
	findReceivers,
	insertNotifications,
	markRead,
	markReadUpTo,
	notificationPage
} from './repository';
import { textsFor, type Texts } from './texts';

/** One event for one person. The email says what the line says unless `body` has more to tell. */
export type Notice = Notification & { personId: string; body?: (texts: Texts) => string };

export type Receiver = { email: string | null; locale: Locale | null };

/** All that one event writes for one person: the line in the bell and, with an address, the email. */
export function messagesFor({ email, locale }: Receiver, notice: Notice) {
	const { personId, kind, data, body } = notice;
	const texts = textsFor(locale);
	const { title, detail } = lineFor(notice, texts);
	const mail = email && {
		toEmail: email,
		subject: mailSubject(title),
		body: body?.(texts) ?? [title, detail].filter(Boolean).join('\n')
	};
	return { notification: { personId, kind, data }, mail: mail || undefined };
}

// Written in the caller's transaction, so an event that is rolled back tells nobody.
export async function notify(tx: Tx, notices: Notice[]) {
	if (!notices.length) return;
	const personIds = [...new Set(notices.map(({ personId }) => personId))];
	const receivers = new Map((await findReceivers(tx, personIds)).map((row) => [row.id, row]));
	const messages = notices.flatMap((notice) => {
		const receiver = receivers.get(notice.personId);
		return receiver ? [messagesFor(receiver, notice)] : [];
	});
	await insertNotifications(
		tx,
		messages.map(({ notification }) => notification)
	);
	await enqueueMail(
		tx,
		messages.flatMap(({ mail }) => mail ?? [])
	);
}

export async function bellState({ personId }: Actor) {
	const [count, page] = await Promise.all([
		countUnread(personId),
		notificationPage(personId, { limit: 1 })
	]);
	return { count, newest: page.items.at(0)?.id ?? null };
}

export async function readNotification(actor: Actor, id: string) {
	if (!(await markRead(actor.personId, id))) throw new NotFoundError();
	return {};
}

export async function readNotificationsUpTo(actor: Actor, id: string) {
	await markReadUpTo(actor.personId, id);
	return {};
}
