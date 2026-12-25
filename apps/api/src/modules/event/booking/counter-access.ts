import { eventPageQuery } from '@grii/shared';
import { eventDoorScope } from '../../attendance/door/event-service';
import type { Actor } from '../../scope/actor';
import { publicEventDetail, readPublicEvent } from '../setup/public-service';
import { counterEventRows } from './counter-list-repository';

export async function counterEvent(actor: Actor, eventId: string) {
	const snapshot = await readPublicEvent(eventId, eventDoorScope(actor));
	return { ...publicEventDetail(snapshot, new Date()), branchId: snapshot.event.branchId };
}

export async function counterEvents(actor: Actor, query: unknown) {
	const { limit, cursor } = eventPageQuery.parse(query);
	const rows = await counterEventRows(eventDoorScope(actor), new Date(), limit + 1, cursor);
	const items = rows.slice(0, limit);
	const last = items.at(-1);
	return {
		items,
		nextCursor:
			last && rows.length > limit ? last.bookingClosesAt.toISOString() + '/' + last.id : null
	};
}
