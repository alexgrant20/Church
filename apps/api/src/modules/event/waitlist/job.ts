import { inTransaction } from '../../../db/client';
import { getSettingsByBranch } from '../../settings/service';
import { placeMoves } from '../booking/place-moves';
import { withBookingSlot } from '../booking/slot';
import { lockEvent } from '../setup/repository';
import { offerFreed } from './offer';
import { counterEventPage, dueEvents, dueRows, waitingNeeds } from './repository';

export function offerForEvent(eventId: string, now = new Date()) {
	return withBookingSlot(() => inTransaction((tx) => offerFreed(tx, eventId, now)));
}

export async function runHoldsAndOffers(now: Date) {
	const events = await dueEvents(now);
	const minutes = await getSettingsByBranch(
		'events.holdMinutes',
		events.map(({ branchId }) => branchId)
	);
	const total = { expired: 0, offered: 0, closed: 0 };
	for (const { id, branchId } of events) {
		const result = await expireEvent(id, now, minutes.get(branchId));
		total.expired += result.expired;
		total.offered += result.offered;
		total.closed += result.closed;
	}
	return total;
}

function expireEvent(id: string, now: Date, holdMinutes?: number) {
	return withBookingSlot(() =>
		inTransaction(async (tx) => {
			const event = await lockEvent(tx, id, 'all');
			const counts = { expired: 0, offered: 0, closed: 0 };
			if (!event) return counts;
			const closed = now >= event.bookingClosesAt;
			while (true) {
				const rows = await dueRows(tx, id, now, closed);
				const needs = await waitingNeeds(
					tx,
					rows.filter(({ status }) => status === 'pending')
				);
				counts.offered += await placeMoves.expireBatch(tx, event, rows, needs, now, holdMinutes);
				counts.expired += needs.size;
				counts.closed += rows.length - needs.size;
				if (rows.length < 500) return counts;
			}
		})
	);
}

export async function checkCounters() {
	let cursor: string | undefined;
	while (true) {
		const page = await counterEventPage(cursor);
		for (const { id } of page) {
			await withBookingSlot(() =>
				inTransaction(async (tx) => {
					const event = await lockEvent(tx, id, 'all');
					if (event) await placeMoves.reconcile(tx, event);
				})
			);
		}
		if (page.length < 100) return;
		cursor = page.at(-1)?.id;
	}
}
