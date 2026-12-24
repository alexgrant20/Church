import { priceBooking, type BookingInput, type EventDetail, type Locale } from '@grii/shared';
import { ConflictError, NotFoundError, ValidationError } from '../../../errors';
import type { Actor } from '../../scope/actor';
import { textsFor, type Texts } from '../../notification/texts';
import { getSetting } from '../../settings/service';
import { readPublicEvent, publicEventDetail } from '../setup/public-service';
import { bookingBranch, bookingHousehold } from './repository';
import { checkAnswers, checkPeople } from './validate';

function checkGuest(event: EventDetail, guest: BookingInput['guest']) {
	if (event.audience === 'members') throw new NotFoundError('error_members_only');
	if (!guest) throw new ValidationError({ guest: 'error_required' });
	if (!guest.email) throw new ValidationError({ 'guest.email': 'error_required' });
	if (event.askAddress && !guest.address)
		throw new ValidationError({ 'guest.address': 'error_required' });
}

function describeTickets(
	event: EventDetail,
	input: BookingInput,
	names: Map<string, string>,
	texts: Texts
) {
	return input.people.map((person, index) => {
		const name = person.personId ? names.get(person.personId) : person.name;
		const ticket = event.ticketTypes.find(({ id }) => id === person.ticketTypeId)!.name;
		const extras = person.addOns.map(({ addOnId, choice }) => {
			const extra = event.addOns.find(({ id }) => id === addOnId)!.name;
			return choice ? extra + ' (' + choice + ')' : extra;
		});
		return (name ?? texts.guest(index + 1)) + ': ' + [ticket, ...extras].join(', ');
	});
}

async function loadEvent(eventId: string) {
	const [event, branch] = await Promise.all([readPublicEvent(eventId), bookingBranch(eventId)]);
	const minutes = await getSetting('events.holdMinutes', branch.branchId);
	return { event, branch, minutes };
}

const eventReads = new Map<string, ReturnType<typeof loadEvent>>();

function readEvent(eventId: string) {
	const pending = eventReads.get(eventId);
	if (pending) return pending;
	// Share only overlapping reads so request-specific time and validation stay independent.
	const read = loadEvent(eventId).finally(() => eventReads.delete(eventId));
	eventReads.set(eventId, read);
	return read;
}

export async function prepareBooking(
	actor: Actor | null,
	eventId: string,
	input: BookingInput,
	now: Date,
	locale: Locale
) {
	const ids = input.people.flatMap(({ personId }) => (personId ? [personId] : []));
	const [{ event: snapshot, branch, minutes }, people] = await Promise.all([
		readEvent(eventId),
		actor ? bookingHousehold(eventId, actor.personId, ids) : []
	]);
	const event = publicEventDetail(snapshot, now);
	if (actor && !people.length) throw new NotFoundError();
	if (now < new Date(event.bookingOpensAt) || now >= new Date(event.bookingClosesAt))
		throw new ConflictError('error_booking_closed');
	if (!actor) checkGuest(event, input.guest);
	checkPeople(
		event,
		input,
		people.map(({ id, birthDate }) => ({ personId: id, birthDate })),
		actor ? 'member' : 'guest',
		branch.timeZone
	);
	checkAnswers(event, input);
	const price = priceBooking(event, input, now);
	const already = input.people.findIndex(
		({ personId }) =>
			personId && people.some((person) => person.id === personId && person.alreadyBooked)
	);
	if (event.oneBookingPerPerson && already >= 0)
		throw new ValidationError({ ['people.' + already + '.personId']: 'error_already_booked' });
	if (price.total > 0 && !event.onlinePayment) throw new ConflictError('error_no_online_payment');
	const email = actor ? people[0]?.email : input.guest?.email;
	const texts = textsFor(actor ? people[0].locale : locale);
	const details = {
		event: event.title,
		session: event.sessions.find(({ id }) => id === input.sessionId)!.name,
		currency: event.currency,
		timezone: branch.timeZone,
		paid: 0,
		lines: email
			? describeTickets(
					event,
					input,
					new Map(people.map(({ id, fullName }) => [id, fullName])),
					texts
				)
			: []
	};
	return { price, minutes, email, details, texts };
}
