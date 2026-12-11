import { api, call } from '$lib/api/api';

const sessions = api.door['event-sessions'];
export const getDoorSession = (id: string) => call(sessions({ id }).get());
export const listDoorSessions = (cursor: string | null) =>
	call(sessions.get({ query: { cursor: cursor ?? undefined } }));
export const lookUpDoorTicket = (sessionId: string, code: string) =>
	call(api.door.tickets({ code }).get({ query: { sessionId } }));
export const bookedPeople = (sessionId: string, q: string, cursor: string | null) =>
	call(sessions({ id: sessionId }).people.get({ query: { q, cursor: cursor ?? undefined } }));
export const checkInBooked = (sessionId: string, bookingPersonIds: string[]) =>
	call(api.door['event-check-ins'].post({ sessionId, bookingPersonIds }));

export type DoorSession = Awaited<ReturnType<typeof getDoorSession>>;
export type DoorTicket = Awaited<ReturnType<typeof lookUpDoorTicket>>;
export type DoorAttendee = DoorTicket['people'][number];
