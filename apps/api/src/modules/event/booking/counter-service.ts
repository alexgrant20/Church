import { priceBooking, type CounterBookingInput, type Locale } from '@grii/shared';
import type { Tx } from '../../../db/client';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../../../errors';
import { registeredBookingPeople } from '../../attendance/door/register-service';
import { createdDiff } from '../../audit/diff';
import type { Actor } from '../../scope/actor';
import { assertCheckInBranch, getCheckInBranchIds } from '../../scope/scope';
import { readPublicEvent, publicEventDetail } from '../setup/public-service';
import { lockEventForBooking } from '../setup/repository';
import { bookingAvailability, readBookingCapacity } from './booking-capacity-repository';
import type { NewBooking } from './insert-repository';
import { fits, placeMoves } from './place-moves';
import { bookingBranch, readBooking } from './repository';
import { withTicketCode } from './ticket-code';
import { bookingTransaction } from './transaction';
import { checkAnswers, checkPeople } from './validate';

export async function prepareCounterBooking(
	actor: Actor,
	eventId: string,
	input: CounterBookingInput,
	now: Date
) {
	const scope = getCheckInBranchIds(actor);
	if (!scope.length) throw new ForbiddenError();
	const ids = input.people.flatMap(({ personId }) => (personId ? [personId] : []));
	const [snapshot, branch, people] = await Promise.all([
		readPublicEvent(eventId, scope),
		bookingBranch(eventId, scope),
		registeredBookingPeople(ids)
	]);
	const event = publicEventDetail(snapshot, now);
	checkPeople(event, input, people, 'counter', branch.timeZone);
	checkAnswers(event, input);
	if (event.askAddress && (input.guest || !ids.length) && !input.guest?.address)
		throw new ValidationError({ 'guest.address': 'error_required' });
	return { branchId: branch.branchId, price: priceBooking(event, input, now) };
}

export function placeCounterBooking<T>(
	actor: Actor,
	eventId: string,
	input: CounterBookingInput,
	price: NewBooking['price'],
	now: Date,
	locale: Locale,
	complete: (tx: Tx, locked: Awaited<ReturnType<typeof createCounterBooking>>) => Promise<T>
) {
	return withTicketCode((code) =>
		bookingTransaction(eventId, async (tx, acquired) => {
			const locked = await lockEventForBooking(tx, eventId, getCheckInBranchIds(actor));
			acquired();
			if (!locked) throw new NotFoundError();
			const { row: event, nextBookingId: id } = locked;
			assertCheckInBranch(actor, [event.branchId]);
			if (
				event.status !== 'published' ||
				now < event.bookingOpensAt ||
				now >= event.bookingClosesAt
			)
				throw new ConflictError('error_booking_closed');
			const parts = await readBookingCapacity(tx, eventId, price.needs, null);
			if (!fits(bookingAvailability(event, price.needs, parts), price.needs))
				throw new ConflictError('error_full');
			const row = makeCounterRow(actor, eventId, input, price, id, code, locale);
			return complete(tx, await createCounterBooking(tx, event, row));
		})
	);
}

function makeCounterRow(
	actor: Actor,
	eventId: string,
	input: CounterBookingInput,
	price: NewBooking['price'],
	id: string,
	ticketCode: string,
	locale: Locale
): NewBooking {
	const channel = 'counter';
	const status = 'confirmed';
	const personId = input.guest
		? undefined
		: input.people.find(({ personId }) => personId)?.personId;
	return {
		id,
		channel,
		locale,
		createdByPersonId: actor.personId,
		sessionId: input.sessionId,
		ticketCode,
		personId,
		guest: input.guest,
		status,
		holdUntil: null,
		input,
		price,
		audit: {
			created: createdDiff({
				channel,
				createdByPersonId: actor.personId,
				eventId,
				sessionId: input.sessionId,
				total: price.total
			}),
			moved: createdDiff({ status, holdUntil: null })
		}
	};
}

async function createCounterBooking(
	tx: Tx,
	event: NonNullable<Awaited<ReturnType<typeof lockEventForBooking>>>['row'],
	row: NewBooking
) {
	await placeMoves.create(tx, event, row);
	return { event, booking: await readBooking(tx, { id: row.id, eventId: event.id }) };
}
