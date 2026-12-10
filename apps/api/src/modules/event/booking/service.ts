import { randomInt } from 'node:crypto';
import postgres from 'postgres';
import { bookingInput, eventUuid, type BookingInput } from '@grii/shared';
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
import { bookingTransaction } from './transaction';

const alphabet = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const makeTicketCode = () =>
	Array.from({ length: 8 }, () => alphabet[randomInt(alphabet.length)]).join('');

type Create = Awaited<ReturnType<typeof prepareBooking>> & {
	eventId: string;
	actor: Actor | null;
	input: BookingInput;
	guestIpHash: Buffer | null;
	now: Date;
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
	const { actor, eventId, input, price, now, minutes, guestIpHash, accessToken } = create;
	const status = !canFit ? 'waitlisted' : actor && price.total === 0 ? 'confirmed' : 'pending';
	const holdUntil = status === 'pending' ? new Date(+now + minutes * 60_000) : null;
	const notice = deferMail ? undefined : bookingNotice(create, id, ticketCode, status);
	return {
		id,
		sessionId: input.sessionId,
		personId: actor?.personId,
		guest: actor ? undefined : input.guest,
		guestIpHash,
		status,
		holdUntil,
		ticketCode,
		accessTokenHash: notice?.hash ?? (accessToken ? guestTokenHash(accessToken) : undefined),
		mail: notice?.mail,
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

function bookingNotice(
	create: Create,
	id: string,
	ticketCode: string,
	status: 'pending' | 'confirmed' | 'waitlisted'
) {
	const { actor, email, details, price, accessToken } = create;
	if (!email || (actor && status !== 'confirmed')) return;
	return bookingMessage(
		{ id, bookerPersonId: actor?.personId ?? null, total: price.total, ticketCode },
		status === 'pending' ? 'confirm_link' : status,
		details,
		email,
		accessToken
	);
}

async function book(create: Create) {
	const run = (code: string) =>
		bookingTransaction(create.eventId, (tx, acquired) => place(tx, create, code, acquired));
	try {
		return await run(makeTicketCode());
	} catch (error) {
		const cause = error instanceof Error ? error.cause : undefined;
		if (
			!(cause instanceof postgres.PostgresError) ||
			cause.constraint_name !== 'bookings_ticket_code_live'
		)
			throw error;
		return run(makeTicketCode());
	}
}

export async function createBooking(
	actor: Actor | null,
	eventId: string,
	body: unknown,
	ip: string,
	now = new Date()
) {
	await countBookingAttempt(ip, actor?.personId);
	const input = bookingInput.parse(body);
	eventUuid.parse(eventId);
	const prepared = await prepareBooking(actor, eventId, input, now);
	const guestIpHash = actor ? null : keyedHash('ip:' + ip);
	const accessToken = !actor && prepared.price.total > 0 ? newToken() : undefined;
	const booking = await book({ ...prepared, eventId, actor, input, guestIpHash, now, accessToken });
	return {
		bookingId: booking.id,
		status: booking.status,
		holdUntil: booking.holdUntil?.toISOString() ?? null,
		ticketCode: booking.ticketCode,
		...(accessToken && { accessToken })
	};
}
