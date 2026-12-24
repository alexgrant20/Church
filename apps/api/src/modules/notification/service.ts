import type { Tx } from '../../db/client';
import { NotFoundError } from '../../errors';
import { enqueueMail } from '../outbox/service';
import type { Actor } from '../scope/actor';
import { lineFor, mailSubject, type Notification } from './kinds';
import {
	countUnread,
	findReceivers,
	insertNotifications,
	markRead,
	markReadUpTo
} from './repository';
import { textsFor, type Texts } from './texts';

/** One event for one person. The email says what the line says unless `body` has more to tell. */
export type Notice = Notification & { personId: string; body?: (texts: Texts) => string };

function mailFor(notice: Notice, texts: Texts) {
	const { title, detail } = lineFor(notice, texts);
	return {
		subject: mailSubject(title),
		body: notice.body?.(texts) ?? [title, detail].filter(Boolean).join('\n')
	};
}

// Written in the caller's transaction, so an event that is rolled back tells nobody.
export async function notify(tx: Tx, notices: Notice[]) {
	if (!notices.length) return;
	const personIds = [...new Set(notices.map(({ personId }) => personId))];
	const receivers = new Map((await findReceivers(tx, personIds)).map((row) => [row.id, row]));
	const live = notices.filter(({ personId }) => receivers.has(personId));
	await insertNotifications(
		tx,
		live.map(({ personId, kind, data }) => ({ personId, kind, data }))
	);
	await enqueueMail(
		tx,
		live.flatMap((notice) => {
			const { email, locale } = receivers.get(notice.personId)!;
			return email ? [{ toEmail: email, ...mailFor(notice, textsFor(locale)) }] : [];
		})
	);
}

export async function unreadCount(actor: Actor) {
	return { count: await countUnread(actor.personId) };
}

export async function readNotification(actor: Actor, id: string) {
	if (!(await markRead(actor.personId, id))) throw new NotFoundError();
	return {};
}

export async function readNotificationsUpTo(actor: Actor, id: string) {
	await markReadUpTo(actor.personId, id);
	return {};
}
