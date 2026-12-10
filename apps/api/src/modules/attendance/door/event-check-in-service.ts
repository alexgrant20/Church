import { eventUuid } from '@grii/shared';
import { z } from 'zod';
import { inTransaction } from '../../../db/client';
import { ConflictError, NotFoundError } from '../../../errors';
import { diffChanges } from '../../audit/diff';
import { recordAudit } from '../../audit/record';
import type { Actor } from '../../scope/actor';
import { openWithWindows } from '../window';
import { changeTicketCheckIns, peopleForCheckIn } from './event-check-in-repository';
import { eventDoorScope } from './event-service';

const inputSchema = z.object({
	bookingPersonIds: z
		.array(eventUuid, 'error_invalid')
		.min(1, 'error_required')
		.max(100, 'error_too_many')
});

export function checkInEventPeople(actor: Actor, input: unknown, undo = false, now = new Date()) {
	const ids = [...new Set(inputSchema.parse(input).bookingPersonIds)];
	const scope = eventDoorScope(actor);
	return inTransaction(async (tx) => {
		const rows = await peopleForCheckIn(tx, ids, scope);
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
