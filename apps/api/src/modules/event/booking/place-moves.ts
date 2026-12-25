import { insertBooking, type NewBooking } from './insert-repository';
import { scheduledPlaceMoves } from './scheduled-place-moves';
import { offerFreed } from '../waitlist/offer';
import type { Needs } from '@grii/shared';
import type { Tx } from '../../../db/client';
import { ConflictError } from '../../../errors';
import { diffChanges } from '../../audit/diff';
import { recordAudit } from '../../audit/record';
import type { EventRow } from '../setup/repository';
import {
	bookingCapacity,
	bookingNeeds,
	changeCounters,
	counterUpdates,
	type Capacity
} from './counter-repository';
import { type BookingRow, paidAmount, saveBooking, setUniquePeople } from './repository';

export function fits(free: Capacity, needs: Needs) {
	return (
		free.event >= needs.people &&
		free.sessions[needs.sessionId] >= needs.people &&
		Object.entries(needs.ticketTypes).every(([id, count]) => free.ticketTypes[id] >= count) &&
		Object.entries(needs.addOns).every(([id, count]) => free.addOns[id] >= count)
	);
}

function holdsPlaces(status: BookingRow['status']) {
	return status === 'pending' || status === 'confirmed';
}

export function bookingAudit(
	tx: Tx,
	event: EventRow,
	booking: BookingRow,
	action: string,
	diff: object,
	actorPersonId: string | null = null
) {
	return recordAudit(tx, {
		actorPersonId,
		entityId: booking.id,
		entityType: 'booking',
		branchId: event.branchId,
		action: 'booking.' + action,
		diff
	});
}

async function move(
	tx: Tx,
	event: EventRow,
	booking: BookingRow,
	fields: Partial<BookingRow>,
	action: string,
	actor?: string | null
) {
	const row = await saveBooking(tx, booking, fields);
	await bookingAudit(tx, event, booking, action, diffChanges(booking, fields), actor);
	return row;
}

export const placeMoves = {
	...scheduledPlaceMoves,
	create(tx: Tx, event: EventRow, row: NewBooking) {
		const needs = row.price.needs;
		const updates = holdsPlaces(row.status)
			? counterUpdates(event.id, bookingCapacity(needs), 1)
			: [];
		return insertBooking(tx, event.id, event.branchId, event.oneBookingPerPerson, row, updates);
	},
	async take(
		tx: Tx,
		event: EventRow,
		booking: BookingRow,
		needs: Needs,
		status: 'pending' | 'confirmed',
		holdUntil: Date | null,
		actorPersonId: string | null
	) {
		if (holdsPlaces(booking.status)) throw new ConflictError();
		await changeCounters(tx, booking, needs, 1);
		if (booking.status !== 'waitlisted')
			await setUniquePeople(tx, booking, event.oneBookingPerPerson);
		return move(tx, event, booking, { status, holdUntil }, status, actorPersonId);
	},
	async release(
		tx: Tx,
		event: EventRow,
		booking: BookingRow,
		status: 'expired' | 'cancelled',
		now: Date,
		options: { reason?: string; actor?: string; paid?: number } = {}
	) {
		if (booking.status === 'cancelled' || (booking.status === 'expired' && status === 'expired'))
			throw new ConflictError();
		const held = holdsPlaces(booking.status);
		if (held) await changeCounters(tx, booking, await bookingNeeds(tx, booking), -1);
		await setUniquePeople(tx, booking, false);
		const paid = options.paid ?? (await paidAmount(tx, booking.id));
		const row = await move(
			tx,
			event,
			booking,
			{
				status,
				holdUntil: null,
				refundDue: booking.refundDue || paid > 0,
				...(options.reason && { cancelReason: options.reason })
			},
			status,
			options.actor
		);
		if (held || booking.status === 'waitlisted') await offerFreed(tx, event.id, now);
		return row;
	},
	async confirm(tx: Tx, event: EventRow, booking: BookingRow) {
		if (booking.status !== 'pending') throw new ConflictError();
		return move(
			tx,
			event,
			booking,
			{ status: 'confirmed', holdUntil: null },
			'confirmed',
			booking.bookerPersonId
		);
	}
};
