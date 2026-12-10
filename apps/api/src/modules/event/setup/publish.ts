import type { Tx } from '../../../db/client';
import { ValidationError } from '../../../errors';
import { eventParts, type EventRow } from './repository';

export async function validatePublish(tx: Tx, event: EventRow) {
	validatePublishParts(event, await eventParts(event.id, tx));
}

export function validatePublishParts(
	{ bookingClosesAt }: Pick<EventRow, 'bookingClosesAt'>,
	{ sessions, ticketTypes }: { sessions: { endsAt: Date }[]; ticketTypes: readonly unknown[] }
) {
	if (!sessions.length) throw new ValidationError({ sessions: 'error_needs_session' });
	if (!ticketTypes.length) throw new ValidationError({ ticketTypes: 'error_needs_ticket_type' });
	if (!sessions.some((session) => session.endsAt >= bookingClosesAt))
		throw new ValidationError({ bookingClosesAt: 'error_after_last_session' });
}
