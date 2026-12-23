import {
	ageOn,
	priceBooking,
	type BookingDetail,
	type BookingInput,
	type EventDetail
} from '@grii/shared';
import { branchDate } from '../schedule/schedule';

export type Mode = 'member' | 'guest' | 'counter';
export type Person = BookingInput['people'][number];
export type DraftPerson = Person & { key: string; displayName: string; sessionAge?: number | null };
export type Guest = Omit<NonNullable<BookingInput['guest']>, 'consent'> & { consent: boolean };
export type Draft = {
	sessionId: string;
	people: DraftPerson[];
	answers: BookingInput['answers'];
	guest: Guest;
};

export function stepCount(event: { questions: readonly unknown[] }): 3 | 4 {
	return event.questions.length ? 4 : 3;
}

export function blankDraft(event: EventDetail): Draft {
	return {
		sessionId: event.sessions.length === 1 ? event.sessions[0].id : '',
		people: [],
		answers: [],
		guest: { name: '', email: '', phone: '', address: '', consent: false }
	};
}

export function fittingTickets(event: EventDetail, draft: Draft, person: DraftPerson) {
	const start = event.sessions.find(({ id }) => id === draft.sessionId)?.startsAt;
	const localDay = start && branchDate(start, event.timezone);
	const age =
		person.sessionAge ?? (person.birthDate && localDay ? ageOn(person.birthDate, localDay) : null);
	return event.ticketTypes.filter(
		({ minAge, maxAge }) =>
			(minAge === null && maxAge === null) ||
			(age !== null && age >= (minAge ?? 0) && age <= (maxAge ?? Infinity))
	);
}

export function sellableTickets(
	event: EventDetail,
	draft: Draft,
	person: DraftPerson,
	counter: boolean
) {
	return fittingTickets(event, draft, person).filter(
		({ price }) => counter || event.onlinePayment || price === 0
	);
}

/** Whether the places left are too few for this booking. The server decides again when it is sent. */
export function joinsWaitlist(event: EventDetail, draft: Draft) {
	const { needs } = priceBooking(event, draft, new Date());
	const short = (
		parts: { id: string; placesLeft: number | null }[],
		wanted: Record<string, number>
	) => parts.some(({ id, placesLeft }) => placesLeft !== null && (wanted[id] ?? 0) > placesLeft);
	return (
		event.full ||
		short([event], { [event.id]: needs.people }) ||
		short(event.sessions, { [needs.sessionId]: needs.people }) ||
		short(event.ticketTypes, needs.ticketTypes) ||
		short(event.addOns, needs.addOns)
	);
}

export function prepareTickets(event: EventDetail, draft: Draft, counter: boolean) {
	for (const person of draft.people) {
		const options = sellableTickets(event, draft, person, counter);
		person.addOns = person.addOns.filter(({ addOnId }) =>
			event.addOns.some(({ id }) => id === addOnId)
		);
		if (!options.some(({ id }) => id === person.ticketTypeId))
			person.ticketTypeId = options.length === 1 ? options[0].id : '';
	}
}

export function bookingBody(draft: Draft, mode: Mode) {
	const { guest, people, answers: commonAnswers, sessionId } = draft;
	return {
		sessionId,
		people: people.map(({ name, birthDate, personId, ticketTypeId, addOns, answers }) => ({
			ticketTypeId,
			addOns,
			answers: answers.filter(({ value }) => value.trim()),
			personId,
			name: name?.trim() || undefined,
			birthDate: personId ? undefined : birthDate || undefined
		})),
		answers: commonAnswers.filter(({ value }) => value.trim()),
		guest: mode === 'guest' ? { ...guest, address: guest.address?.trim() || undefined } : undefined
	};
}

export function counterBody(draft: Draft) {
	const { email, phone, address } = draft.guest;
	const name = draft.people.find((person) => !person.personId)?.name?.trim();
	const registered = draft.people.some((person) => !!person.personId);
	const guest =
		name && (!registered || email || phone || address)
			? {
					name,
					email: email?.trim() || undefined,
					phone: phone.trim() || undefined,
					address: address?.trim() || undefined
				}
			: undefined;
	return { ...bookingBody(draft, 'member'), guest };
}

export function errorStep(path: string, count: number) {
	if (/(^|\.)answers(\.|$)/.test(path)) return Math.min(3, count - 1);
	if (/\.(ticketTypeId|addOns)(\.|$)/.test(path)) return 2;
	return 1;
}

const drafts = new Map<string, { eventId: string; draft: Draft }>();
let retryDraft: { eventId: string; draft: Draft } | undefined;
let checkoutId: string | undefined;

export function requestCheckout(id: string) {
	checkoutId = id;
}

export function takeCheckout(id: string) {
	if (checkoutId !== id) return false;
	checkoutId = undefined;
	return true;
}

export function rememberDraft(id: string, eventId: string, draft: Draft) {
	drafts.set(id, { eventId, draft: structuredClone(draft) });
}

export function prepareBookAgain(booking: BookingDetail, event: EventDetail) {
	retryDraft = drafts.get(booking.id);
	drafts.delete(booking.id);
	if (retryDraft || !booking.replay) return;
	const { sessionId, people, answers } = booking.replay;
	retryDraft = {
		eventId: booking.eventId,
		draft: {
			...blankDraft(event),
			sessionId,
			answers,
			people: people.map((person) => ({
				...person,
				key: person.personId ?? crypto.randomUUID(),
				displayName: person.personId ? (person.name ?? '') : ''
			}))
		}
	};
}

export function takeDraft(eventId: string) {
	if (retryDraft?.eventId !== eventId) return undefined;
	const { draft } = retryDraft;
	retryDraft = undefined;
	return draft;
}

const bookingTokenKey = (id: string) => 'grii.booking.' + id;

export function saveBookingToken(id: string, token: string) {
	sessionStorage.setItem(bookingTokenKey(id), token);
}

export function readBookingToken(id: string, replaceUrl: (url: URL) => void) {
	const fragment = new URLSearchParams(location.hash.slice(1));
	const token = fragment.get('t');
	if (token !== null) {
		if (/^[A-Za-z0-9_-]{43}$/.test(token)) saveBookingToken(id, token);
		const url = new URL(location.href);
		url.hash = '';
		replaceUrl(url);
	}
	return sessionStorage.getItem(bookingTokenKey(id)) ?? undefined;
}
