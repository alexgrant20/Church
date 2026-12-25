import { eventCheckInInput } from '@grii/shared';
import { inTransaction } from '../../../db/client';
import { ConflictError, NotFoundError } from '../../../errors';
import { diffChanges } from '../../audit/diff';
import { recordAudit } from '../../audit/record';
import type { Actor } from '../../scope/actor';
import { openWithWindows } from '../window';
import { changeTicketCheckIns, peopleForCheckIn } from './event-check-in-repository';
import { eventDoorScope } from './event-service';

export function checkInEventPeople(actor: Actor, input: unknown, undo = false) {
	const now = new Date();
	const { sessionId, bookingPersonIds } = eventCheckInInput.parse(input);
	const ids = [...new Set(bookingPersonIds)];
	const scope = eventDoorScope(actor);
	return inTransaction(async (tx) => {
		const rows = await peopleForCheckIn(tx, sessionId, ids, scope);
		if (rows.length !== ids.length) throw new NotFoundError();
		if (rows.some(({ status }) => status !== 'confirmed'))
			throw new ConflictError('error_not_confirmed');
		if ((await openWithWindows(rows, now, tx)).length !== ids.length)
			throw new ConflictError('error_check_in_closed');
		const changed = rows.filter(({ checkedInAt }) => (checkedInAt !== null) === undo);
		if (!changed.length) return { count: 0 };
		const fields = {
			checkedInAt: undo ? null : now,
			checkedInByPersonId: undo ? null : actor.personId
		};
		await changeTicketCheckIns(
			tx,
			changed.map(({ id }) => id),
			fields
		);
		await recordAudit(
			tx,
			changed.map((row) => ({
				actorPersonId: actor.personId,
				branchId: row.branchId,
				entityType: 'booking_person',
				entityId: row.id,
				action: undo ? 'booking.check_in_removed' : 'booking.checked_in',
				diff: diffChanges(row, fields)
			}))
		);
		return { count: changed.length };
	});
}
