import type { Needs } from '@grii/shared';
import type { Tx } from '../../../db/client';
import { getSetting } from '../../settings/service';
import { readCapacity, type Capacity } from '../booking/counter-repository';
import { sendBookingMessages } from '../booking/messages';
import { fits, placeMoves } from '../booking/place-moves';
import { lockEvent } from '../setup/repository';
import { waitingNeeds, waitingRows } from './repository';

type Waiting = { id: string; needs: Needs; createdAt: Date };

function spend(pool: Record<string, number>, use: Record<string, number>) {
	for (const [id, count] of Object.entries(use)) pool[id] -= count;
}

export function pickOffers(free: Capacity, waiting: Waiting[]): string[] {
	const available = structuredClone(free);
	const picked: string[] = [];
	for (const { id, needs } of waiting.toSorted(
		(a, b) => +a.createdAt - +b.createdAt || a.id.localeCompare(b.id)
	)) {
		if (!fits(available, needs)) continue;
		picked.push(id);
		available.event -= needs.people;
		available.sessions[needs.sessionId] -= needs.people;
		spend(available.ticketTypes, needs.ticketTypes);
		spend(available.addOns, needs.addOns);
	}
	return picked;
}

export async function offerFreed(
	tx: Tx,
	eventId: string,
	now: Date,
	holdMinutes?: number
): Promise<number> {
	const event = await lockEvent(tx, eventId, 'all');
	if (!event || event.status !== 'published' || now >= event.bookingClosesAt) return 0;
	const free = await readCapacity(tx, event);
	const waiting = free.event > 0 ? await waitingRows(tx, eventId, free) : [];
	if (!waiting.length) return 0;
	const needs = await waitingNeeds(tx, waiting);
	const chosen = new Set(
		pickOffers(
			free,
			waiting.map(({ id, createdAt }) => ({ id, createdAt, needs: needs.get(id)! }))
		)
	);
	if (!chosen.size) return 0;
	const minutes = holdMinutes ?? (await getSetting('events.holdMinutes', event.branchId, tx));
	const offered = await placeMoves.offerBatch(
		tx,
		event,
		waiting.filter(({ id }) => chosen.has(id)),
		needs,
		new Date(+now + minutes * 60_000)
	);
	for (const [status, kind] of [
		['pending', 'offer'],
		['confirmed', 'confirmed']
	] as const)
		await sendBookingMessages(
			tx,
			offered.filter((booking) => booking.status === status),
			kind
		);
	// Every row read fits on its own, so each round offers at least one and the line runs out.
	return chosen.size + (await offerFreed(tx, eventId, now, minutes));
}
