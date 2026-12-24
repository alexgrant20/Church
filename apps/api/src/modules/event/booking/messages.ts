import { formatMoney, type Currency } from '@grii/shared';
import { config } from '../../../config';
import type { Tx } from '../../../db/client';
import { newToken } from '../../auth/identifier';
import { mailSubject } from '../../notification/line';
import { notify, type Notice, type Receiver } from '../../notification/service';
import { textsFor, type Texts } from '../../notification/texts';
import { formatWhen } from '../../notification/when';
import { enqueueMail } from '../../outbox/service';
import { guestTokenHash } from './guest-link';
import { bookingDetails, rotateGuestTokens, type BookingDetails } from './mail-repository';
import type { BookingRow } from './repository';

export type BookingMessage = 'confirmed' | 'confirm_link' | 'offer' | 'waitlisted';
type MessageBooking = Pick<BookingRow, 'id' | 'total' | 'adjustment' | 'ticketCode' | 'holdUntil'>;

function subjectFor(kind: BookingMessage, event: string, texts: Texts) {
	if (kind === 'confirm_link') return texts.completeBooking;
	if (kind === 'waitlisted') return texts.waitlisted;
	return mailSubject(kind === 'offer' ? texts.placeFree(event) : texts.bookingConfirmed(event));
}

function bodyFor(
	booking: MessageBooking,
	kind: BookingMessage,
	details: BookingDetails,
	texts: Texts,
	token?: string
) {
	const money = (amount: number) => formatMoney(amount, details.currency as Currency);
	const { holdUntil } = booking;
	return [
		details.event,
		details.session,
		...details.tickets.map(
			({ name, items }, index) => (name ?? texts.guest(index + 1)) + ': ' + items.join(', ')
		),
		...(kind === 'offer' && holdUntil
			? [texts.completeBefore(formatWhen(holdUntil, details.timezone, texts.locale))]
			: []),
		texts.total + ': ' + money(booking.total + booking.adjustment),
		texts.paid + ': ' + money(details.paid),
		texts.ticketCode + ': ' + booking.ticketCode,
		config.BOOKING_PUBLIC_ORIGIN + '/bookings/' + booking.id + (token ? '#t=' + token : '')
	].join('\n');
}

/** Booking Guests cannot sign in, so each email carries the link that opens their booking. */
export function guestMessage(
	booking: MessageBooking,
	kind: BookingMessage,
	details: BookingDetails,
	{ email, locale }: Receiver & { email: string },
	token = newToken()
) {
	const texts = textsFor(locale);
	const mail = {
		toEmail: email,
		subject: subjectFor(kind, details.event, texts),
		body: bodyFor(booking, kind, details, texts, token)
	};
	return { mail, accessTokenHash: guestTokenHash(token) };
}

/** Members see on screen that they must pay or are waitlisted, so nothing is sent for either. */
export function memberNotice(
	booking: MessageBooking,
	kind: BookingMessage,
	details: BookingDetails,
	personId: string
): Notice | undefined {
	const { event, timezone } = details;
	const { id: bookingId, holdUntil } = booking;
	const body = (texts: Texts) => bodyFor(booking, kind, details, texts);
	if (kind === 'confirmed')
		return { personId, kind: 'booking_confirmed', data: { bookingId, event }, body };
	if (kind !== 'offer') return;
	const data = { bookingId, event, holdUntil: holdUntil!.toISOString(), timezone };
	return { personId, kind: 'booking_offer', data, body };
}

/** Members hear it in the app and by email; Booking Guests by email only. */
export async function sendBookingMessages(tx: Tx, bookings: BookingRow[], kind: BookingMessage) {
	const receivers = bookings.filter((row) => row.bookerPersonId || row.guestEmail);
	if (!receivers.length) return;
	const byBooking = await bookingDetails(tx, receivers);
	const notices: Notice[] = [];
	const guests = [];
	for (const booking of receivers) {
		const details = byBooking.get(booking.id);
		if (!details) continue;
		const { id, bookerPersonId, guestEmail, locale } = booking;
		if (bookerPersonId) {
			const notice = memberNotice(booking, kind, details, bookerPersonId);
			if (notice) notices.push(notice);
		} else
			guests.push({ id, ...guestMessage(booking, kind, details, { email: guestEmail!, locale }) });
	}
	await rotateGuestTokens(
		tx,
		guests.map(({ id, accessTokenHash }) => ({ id, hash: accessTokenHash }))
	);
	await enqueueMail(
		tx,
		guests.map(({ mail }) => mail)
	);
	await notify(tx, notices);
}
