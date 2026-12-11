import { doorSearchQuery, eventUuid } from '@grii/shared';
import { NotFoundError } from '../../../errors';
import type { Actor } from '../../scope/actor';
import { eventDoorScope } from './event-service';
import { findDoorSession } from './event-session-repository';
import { findRegisteredBookingPeople } from './repository';
import { doorPeoplePage } from './search';

const counterSearch = doorSearchQuery.omit({ serviceId: true }).extend({ sessionId: eventUuid });

export async function searchCounterRegister(actor: Actor, id: string, query: unknown) {
	const { sessionId, q, cursor } = counterSearch.parse(query);
	const session = await findDoorSession(sessionId, eventDoorScope(actor));
	if (!session || session.eventId !== id) throw new NotFoundError();
	return doorPeoplePage(
		{ id: null, branchId: session.branchId, timezone: session.timezone },
		q,
		cursor,
		session.startsAt
	);
}

export function registeredBookingPeople(ids: string[]) {
	return ids.length ? findRegisteredBookingPeople(ids) : [];
}
