import { bookingInput, eventUuid, type BookingInput, type Locale } from '@grii/shared';
import type { Tx } from '../../../db/client';
import { ConflictError, NotFoundError, TooManyRequestsError } from '../../../errors';
import type { Caller } from '../../../http/caller';
import { keyedHash } from '../../../lib/crypto';
import { createdDiff } from '../../audit/diff';
import { newToken } from '../../auth/identifier';
import { messagesFor } from '../../notification/service';
import { countBookingAttempt } from '../../registration/code/booking-limit';
import type { Actor } from '../../scope/actor';
import { lockEventForBooking } from '../setup/repository';
import { offerFreed } from '../waitlist/offer';
import { bookingAvailability, readBookingCapacity } from './booking-capacity-repository';
import { guestTokenHash } from './guest-link';
import type { NewBooking } from './insert-repository';
import { guestMessage, memberNotice, sendBookingMessages, type BookingMessage } from './messages';
import { fits, placeMoves } from './place-moves';
import { prepareBooking } from './prepare';
import { readBooking } from './repository';
import { withTicketCode } from './ticket-code';
import { bookingTransaction } from './transaction';

type Create = Awaited<ReturnType<typeof prepareBooking>> & {
	eventId: string;
	actor: Actor | null;
	input: BookingInput;
	guestIpHash: Buffer | null;
	now: Date;
	locale: Locale;
	accessToken?: string;
};

async function place(tx: Tx, create: Create, ticketCode: string, acquired: () => void) {
	const { eventId, actor, price, guestIpHash, now, minutes } = create;
	// PostgreSQL executes these in order on the transaction connection, with a fresh snapshot for capacity.
	const lock = lockEventForBooking(tx, eventId).then((locked) => {
		acquired();
		return locked;
	});
	const [locked, parts] = await Promise.all([
		lock,
		readBookingCapacity(tx, eventId, price.needs, guestIpHash)
	]);
	const event = locked?.row;
	if (
		!event ||
		event.status !== 'published' ||
		now < event.bookingOpensAt ||
		now >= event.bookingClosesAt
	)
		throw new ConflictError('error_booking_closed');
	if (!actor && event.audience === 'members') throw new NotFoundError('error_members_only');

	const capacity = bookingAvailability(event, price.needs, parts);
	if (capacity.guestLimit) throw new TooManyRequestsError('error_too_many_bookings');
	const canFit = fits(capacity, price.needs);
	const offer = capacity.waiting;

	const id = locked!.nextBookingId;
	const row = buildBooking(create, id, ticketCode, canFit && !offer, offer);
	await placeMoves.create(tx, event, row);
	if (!offer) return row;
	await offerFreed(tx, eventId, now, minutes);
	const final = await readBooking(tx, { id, eventId });
	if (final.status === 'waitlisted') await sendBookingMessages(tx, [final], 'waitlisted');
	return final;
}

function buildBooking(
	create: Create,
	id: string,
	ticketCode: string,
	canFit: boolean,
	tellLater: boolean
): NewBooking {
	const { actor, eventId, input, price, now, minutes, guestIpHash, accessToken, locale } = create;
	const status = !canFit ? 'waitlisted' : actor && price.total === 0 ? 'confirmed' : 'pending';
	const holdUntil = status === 'pending' ? new Date(+now + minutes * 60_000) : null;
	const booking = { id, ticketCode, holdUntil, total: price.total, adjustment: 0 };
	return {
		id,
		sessionId: input.sessionId,
		personId: actor?.personId,
		guest: actor ? undefined : input.guest,
		guestIpHash,
		status,
		holdUntil,
		ticketCode,
		accessTokenHash: accessToken ? guestTokenHash(accessToken) : undefined,
		...(tellLater
			? {}
			: firstMessages(create, booking, status === 'pending' ? 'confirm_link' : status)),
		locale,
		input,
		price,
		audit: {
			created: createdDiff({
				eventId,
				sessionId: input.sessionId,
				total: price.total,
				channel: 'online'
			}),
			moved: createdDiff({ status, holdUntil })
		}
	};
}

// Written in the same statement as the booking, so telling someone costs no time under the lock.
function firstMessages(
	{ actor, booker, input, details, locale, accessToken }: Create,
	booking: Parameters<typeof guestMessage>[0],
	kind: BookingMessage
) {
	if (!actor || !booker)
		return guestMessage(
			booking,
			kind,
			details,
			{ email: input.guest!.email!, locale },
			accessToken
		);
	const notice = memberNotice(booking, kind, details, actor.personId);
	return notice && messagesFor(booker, notice);
}

function book(create: Create) {
	return withTicketCode((code) =>
		bookingTransaction(create.eventId, (tx, acquired) => place(tx, create, code, acquired))
	);
}

export async function createBooking(
	actor: Actor | null,
	eventId: string,
	body: unknown,
	{ ip, locale }: Caller,
	now = new Date()
) {
	await countBookingAttempt(ip, actor?.personId);
	const input = bookingInput.parse(body);
	eventUuid.parse(eventId);
	const prepared = await prepareBooking(actor, eventId, input, now);
	const guestIpHash = actor ? null : keyedHash('ip:' + ip);
	const accessToken = !actor && prepared.price.total > 0 ? newToken() : undefined;
	const booking = await book({
		...prepared,
		eventId,
		actor,
		input,
		guestIpHash,
		now,
		accessToken,
		locale
	});
	return {
		bookingId: booking.id,
		status: booking.status,
		total: prepared.price.total,
		holdMinutes: prepared.minutes,
		holdUntil: booking.holdUntil?.toISOString() ?? null,
		ticketCode: booking.ticketCode,
		...(accessToken && { accessToken })
	};
}
