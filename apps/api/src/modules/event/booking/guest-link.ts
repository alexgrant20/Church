import { timingSafeEqual } from 'node:crypto';
import { formatMoney, type Currency } from '@grii/shared';
import { config } from '../../../config';
import type { Tx } from '../../../db/client';
import { NotFoundError } from '../../../errors';
import { newToken, tokenHash } from '../../auth/identifier';
import { mailSubject } from '../../notification/kinds';
import { notify, type Notice } from '../../notification/service';
import { textsFor, type Texts } from '../../notification/texts';
import { enqueueMail } from '../../outbox/service';
import {
	bookingEmailDetails,
	bookingTicketLines,
	rotateGuestTokens,
	type BookingMailRow
} from './mail-repository';
import { placeMoves } from './place-moves';
import { lockEventAndBooking, type BookingRow } from './repository';
import type { LockedBooking } from './payment-service';

export type BookingEmail = 'confirmed' | 'confirm_link' | 'offer' | 'waitlisted';

export function guestTokenHash(token?: string) {
	if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) throw new NotFoundError();
	return Buffer.from(tokenHash(token), 'hex');
}

type GuestHashes = Pick<BookingRow, 'accessTokenHash' | 'previousAccessTokenHash'>;
const emptyHash = Buffer.alloc(32);

export function assertGuestHash(booking: GuestHashes, hash: Buffer) {
	const { accessTokenHash, previousAccessTokenHash } = booking;
	const current = timingSafeEqual(
		accessTokenHash?.length === hash.length ? accessTokenHash : emptyHash,
		hash
	);
	const previous = timingSafeEqual(
		previousAccessTokenHash?.length === hash.length ? previousAccessTokenHash : emptyHash,
		hash
	);
	if (
		!(accessTokenHash?.length === hash.length && current) &&
		!(previousAccessTokenHash?.length === hash.length && previous)
	)
		throw new NotFoundError();
}

export function assertGuestToken(booking: BookingRow, token?: string) {
	if (booking.bookerPersonId) throw new NotFoundError();
	assertGuestHash(booking, guestTokenHash(token));
}

type MailBooking = Pick<BookingRow, 'id' | 'bookerPersonId' | 'total' | 'ticketCode'> &
	Partial<Pick<BookingRow, 'adjustment' | 'holdUntil'>>;
type MailDetails = {
	event: string;
	session: string;
	currency: string;
	timezone: string;
	paid: number;
	lines: string[];
};

function subjectFor(kind: BookingEmail, event: string, texts: Texts) {
	if (kind === 'confirm_link') return texts.completeBooking;
	if (kind === 'waitlisted') return texts.waitlisted;
	return mailSubject(kind === 'offer' ? texts.placeFree(event) : texts.bookingConfirmed(event));
}

function bodyFor(
	booking: MailBooking,
	kind: BookingEmail,
	details: MailDetails,
	texts: Texts,
	token?: string
) {
	const money = (amount: number) => formatMoney(amount, details.currency as Currency);
	const { holdUntil } = booking;
	return [
		details.event,
		details.session,
		...details.lines,
		...(kind === 'offer' && holdUntil ? [texts.completeBefore(holdUntil, details.timezone)] : []),
		texts.total + ': ' + money(booking.total + (booking.adjustment ?? 0)),
		texts.paid + ': ' + money(details.paid),
		texts.ticketCode + ': ' + booking.ticketCode,
		config.BOOKING_PUBLIC_ORIGIN + '/bookings/' + booking.id + (token ? '#t=' + token : '')
	].join('\n');
}

export function bookingMessage(
	booking: MailBooking,
	kind: BookingEmail,
	details: MailDetails,
	toEmail: string,
	texts: Texts,
	token = booking.bookerPersonId ? undefined : newToken()
) {
	const mail = {
		toEmail,
		subject: subjectFor(kind, details.event, texts),
		body: bodyFor(booking, kind, details, texts, token)
	};
	return { mail, hash: token ? guestTokenHash(token) : undefined };
}

function memberNotice(
	booking: BookingRow,
	personId: string,
	kind: 'confirmed' | 'offer',
	rows: BookingMailRow[]
): Notice {
	const [{ event, timezone }] = rows;
	const { id: bookingId, holdUntil } = booking;
	const body = (texts: Texts) =>
		bodyFor(booking, kind, { ...rows[0], lines: bookingTicketLines(rows, texts) }, texts);
	if (kind === 'confirmed')
		return { personId, kind: 'booking_confirmed', data: { bookingId, event }, body };
	const data = { bookingId, event, holdUntil: holdUntil!.toISOString(), timezone };
	return { personId, kind: 'booking_offer', data, body };
}

/** Members hear it in the app and by email; Booking Guests, who cannot sign in, by email only. */
export async function sendBookingEmails(
	tx: Tx,
	bookings: BookingRow[],
	kind: 'confirmed' | 'offer' | 'waitlisted'
) {
	const recipients = bookings.filter((row) => row.bookerPersonId || row.guestEmail);
	if (!recipients.length) return;
	const byBooking = await bookingEmailDetails(tx, recipients);
	const notices: Notice[] = [];
	const messages = [];
	const tokens = [];
	for (const booking of recipients) {
		const rows = byBooking.get(booking.id);
		if (!rows) continue;
		if (booking.bookerPersonId) {
			// Members see on screen that they are waitlisted, so nothing is sent for it.
			if (kind !== 'waitlisted')
				notices.push(memberNotice(booking, booking.bookerPersonId, kind, rows));
			continue;
		}
		const texts = textsFor(booking.locale);
		const details = { ...rows[0], lines: bookingTicketLines(rows, texts) };
		const { mail, hash } = bookingMessage(booking, kind, details, booking.guestEmail!, texts);
		messages.push(mail);
		if (hash) tokens.push({ id: booking.id, hash });
	}
	await rotateGuestTokens(tx, tokens);
	await enqueueMail(tx, messages);
	await notify(tx, notices);
}

export function sendBookingEmail(
	tx: Tx,
	booking: BookingRow,
	kind: Parameters<typeof sendBookingEmails>[2]
) {
	return sendBookingEmails(tx, [booking], kind);
}

export async function confirmBooking(
	tx: Tx,
	bookingId: string
): Promise<'confirmed' | 'already' | 'gone'> {
	return confirmLockedBooking(tx, await lockEventAndBooking(tx, bookingId));
}

export async function confirmLockedBooking(
	tx: Tx,
	{ event, booking }: LockedBooking
): Promise<'confirmed' | 'already' | 'gone'> {
	if (booking.status === 'confirmed') return 'already';
	if (booking.status !== 'pending') return 'gone';
	const confirmed = await placeMoves.confirm(tx, event, booking);
	await sendBookingEmail(tx, confirmed, 'confirmed');
	return 'confirmed';
}
