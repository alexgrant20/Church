import { timingSafeEqual } from 'node:crypto';
import { formatMoney, type Currency } from '@grii/shared';
import { config } from '../../../config';
import type { Tx } from '../../../db/client';
import { NotFoundError } from '../../../errors';
import { newToken, tokenHash } from '../../auth/identifier';
import { enqueueMail } from '../../outbox/service';
import { bookingEmailDetails, bookingTicketLines, rotateGuestTokens } from './mail-repository';
import { placeMoves } from './place-moves';
import { lockEventAndBooking, type BookingRow } from './repository';
import type { LockedBooking } from './payment-service';

export type BookingEmail = 'confirmed' | 'confirm_link' | 'offer' | 'waitlisted';
const subjects: Record<BookingEmail, string> = {
	confirmed: 'Booking confirmed',
	confirm_link: 'Complete your booking',
	offer: 'Booking offer',
	waitlisted: 'Booking waitlisted'
};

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
	Partial<Pick<BookingRow, 'adjustment'>>;
type MailDetails = {
	event: string;
	session: string;
	currency: string;
	paid: number;
	lines: string[];
};

export function bookingMessage(
	booking: MailBooking,
	kind: BookingEmail,
	details: MailDetails,
	toEmail: string,
	token = booking.bookerPersonId ? undefined : newToken()
) {
	const link =
		config.BOOKING_PUBLIC_ORIGIN + '/bookings/' + booking.id + (token ? '#t=' + token : '');
	const money = (amount: number) => formatMoney(amount, details.currency as Currency);
	const mail = {
		toEmail,
		subject: subjects[kind],
		body: [
			details.event,
			details.session,
			...details.lines,
			'Total: ' + money(booking.total + (booking.adjustment ?? 0)),
			'Paid: ' + money(details.paid),
			'Ticket code: ' + booking.ticketCode,
			link
		].join('\n')
	};
	return { mail, hash: token ? guestTokenHash(token) : undefined };
}

export async function sendBookingEmails(tx: Tx, bookings: BookingRow[], kind: BookingEmail) {
	const recipients = bookings.filter((row) => row.bookerPersonId || row.guestEmail);
	if (!recipients.length) return;
	const byBooking = await bookingEmailDetails(tx, recipients);
	const messages = [];
	const tokens = [];
	for (const booking of recipients) {
		const details = byBooking.get(booking.id);
		const email = details?.[0].email;
		if (!email) continue;
		const { mail, hash } = bookingMessage(
			booking,
			kind,
			{ ...details[0], lines: bookingTicketLines(details) },
			email
		);
		messages.push(mail);
		if (hash) tokens.push({ id: booking.id, hash });
	}
	await rotateGuestTokens(tx, tokens);
	await enqueueMail(tx, messages);
}

export function sendBookingEmail(tx: Tx, booking: BookingRow, kind: BookingEmail) {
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
