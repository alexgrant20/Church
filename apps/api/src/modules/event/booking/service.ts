import { bookingInput, eventUuid, type BookingInput, type Locale } from '@grii/shared';
import type { Tx } from '../../../db/client';
import { ConflictError, NotFoundError, TooManyRequestsError } from '../../../errors';
import { keyedHash } from '../../../lib/crypto';
import { createdDiff } from '../../audit/diff';
import { newToken } from '../../auth/identifier';
import { countBookingAttempt } from '../../registration/code/booking-limit';
import type { Actor } from '../../scope/actor';
import { lockEventForBooking } from '../setup/repository';
import { offerFreed } from '../waitlist/offer';
import { bookingAvailability, readBookingCapacity } from './booking-capacity-repository';
import { bookingMessage, guestTokenHash, sendBookingEmail } from './guest-link';
import type { NewBooking } from './insert-repository';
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
	if (final.status === 'waitlisted' && !actor) await sendBookingEmail(tx, final, 'waitlisted');
	return final;
}

function buildBooking(
	create: Create,
	id: string,
	ticketCode: string,
	canFit: boolean,
	deferMail = false
): NewBooking {
	const { actor, eventId, input, price, now, minutes, guestIpHash, accessToken, locale } = create;
	const status = !canFit ? 'waitlisted' : actor && price.total === 0 ? 'confirmed' : 'pending';
	const holdUntil = status === 'pending' ? new Date(+now + minutes * 60_000) : null;
	const message = deferMail ? undefined : bookingMail(create, id, ticketCode, status);
	return {
		id,
		sessionId: input.sessionId,
		personId: actor?.personId,
		guest: actor ? undefined : input.guest,
		guestIpHash,
		status,
		holdUntil,
		ticketCode,
		accessTokenHash: message?.hash ?? (accessToken ? guestTokenHash(accessToken) : undefined),
		mail: message?.mail,
		notification:
			actor && status === 'confirmed' && !deferMail
				? {
						personId: actor.personId,
						kind: 'booking_confirmed',
						data: { bookingId: id, event: create.details.event }
					}
				: undefined,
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

function bookingMail(
	create: Create,
	id: string,
	ticketCode: string,
	status: 'pending' | 'confirmed' | 'waitlisted'
) {
	const { actor, email, details, price, accessToken, texts } = create;
	if (!email || (actor && status !== 'confirmed')) return;
	return bookingMessage(
		{ id, bookerPersonId: actor?.personId ?? null, total: price.total, ticketCode },
		status === 'pending' ? 'confirm_link' : status,
		details,
		email,
		texts,
		accessToken
	);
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
	ip: string,
	now = new Date(),
	locale: Locale = 'id'
) {
	await countBookingAttempt(ip, actor?.personId);
	const input = bookingInput.parse(body);
	eventUuid.parse(eventId);
	const prepared = await prepareBooking(actor, eventId, input, now, locale);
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
