import { offerForEvent } from '../waitlist/job';
import { eventPartOrder } from '@grii/shared';
import { inTransaction, type Tx } from '../../../db/client';
import { ConflictError, NotFoundError, ValidationError } from '../../../errors';
import { createdDiff, diffChanges } from '../../audit/diff';
import { recordAudit } from '../../audit/record';
import type { Actor } from '../../scope/actor';
import { getAccessibleBranchIds } from '../../scope/scope';
import { lockWritableEvent } from './event-service';
import {
	findPart,
	insertPart,
	listOrderedParts,
	partEventId,
	partHasLiveBookings,
	savePart,
	savePartOrder,
	type PartKind,
	type OrderedPartKind
} from './parts-repository';
import { partFields, validateEarlyBird } from './parts-validation';
import { validatePublishParts } from './publish';
import { eventParts, type EventRow } from './repository';

const entities = {
	sessions: 'event_session',
	'ticket-types': 'ticket_type',
	'add-ons': 'event_add_on',
	questions: 'event_question'
};

function auditPart(
	actor: Actor,
	event: EventRow,
	kind: PartKind,
	id: string,
	action: string,
	diff: object
) {
	return {
		actorPersonId: actor.personId,
		branchId: event.branchId,
		entityType: entities[kind],
		entityId: id,
		action: entities[kind] + '.' + action,
		diff
	};
}

async function writablePart(tx: Tx, actor: Actor, kind: PartKind, id: string) {
	const eventId = await partEventId(tx, kind, id, getAccessibleBranchIds(actor));
	if (!eventId) throw new NotFoundError();
	const event = await lockWritableEvent(tx, actor, eventId);
	const part = await findPart(tx, kind, event, id);
	if (!part) throw new NotFoundError();
	return { event, part };
}

async function validateSchedule(tx: Tx, event: EventRow, kind: PartKind) {
	if (kind !== 'sessions' && kind !== 'ticket-types') return;
	const parts = await eventParts(event.id, tx);
	if (event.status === 'published') validatePublishParts(event, parts);
	for (const ticket of parts.ticketTypes)
		validateEarlyBird(parts.sessions[0]?.startsAt, ticket.earlyUntil);
}

export function addPart(actor: Actor, eventId: string, kind: PartKind, input: unknown) {
	return inTransaction(async (tx) => {
		const event = await lockWritableEvent(tx, actor, eventId);
		const fields = partFields(kind, input);
		const id = await insertPart(tx, kind, event, fields);
		await validateSchedule(tx, event, kind);
		await recordAudit(
			tx,
			auditPart(actor, event, kind, id, 'created', createdDiff({ ...fields, eventId }))
		);
		return { id };
	});
}

export async function updatePart(actor: Actor, kind: PartKind, id: string, input: unknown) {
	const eventToOffer = await inTransaction(async (tx) => {
		const { event, part } = await writablePart(tx, actor, kind, id);
		const fields = partFields(kind, input, part);
		if ('heldCount' in part) {
			if ('capacity' in fields && fields.capacity != null && fields.capacity < part.heldCount)
				throw new ValidationError({ capacity: 'error_below_held' });
			if ('quota' in fields && fields.quota != null && fields.quota < part.heldCount)
				throw new ValidationError({ quota: 'error_below_held' });
			if ('stock' in fields && fields.stock != null && fields.stock < part.heldCount)
				throw new ValidationError({ stock: 'error_below_held' });
		}
		const diff = diffChanges(part, fields);
		if (!Object.keys(diff).length) return null;
		await savePart(tx, kind, event, id, fields);
		await validateSchedule(tx, event, kind);
		await recordAudit(tx, auditPart(actor, event, kind, id, 'updated', diff));
		return ['capacity', 'quota', 'stock'].some((key) => key in diff) ? event.id : null;
	});
	if (eventToOffer) await offerForEvent(eventToOffer);
	return { id };
}

export function removePart(actor: Actor, kind: PartKind, id: string) {
	return inTransaction(async (tx) => {
		const { event, part } = await writablePart(tx, actor, kind, id);
		if (await partHasLiveBookings(tx, kind, id)) throw new ConflictError('error_part_has_bookings');
		const fields = { deletedAt: new Date() };
		await savePart(tx, kind, event, id, fields);
		await validateSchedule(tx, event, kind);
		await recordAudit(tx, auditPart(actor, event, kind, id, 'removed', diffChanges(part, fields)));
		return { ok: true };
	});
}

export function reorderParts(actor: Actor, eventId: string, kind: OrderedPartKind, input: unknown) {
	return inTransaction(async (tx) => {
		const event = await lockWritableEvent(tx, actor, eventId);
		const { ids } = eventPartOrder.parse(input);
		const parts = await listOrderedParts(tx, kind, event);
		const priorSort = new Map(parts.map((part) => [part.id, part.sort]));
		if (ids.some((id) => !priorSort.has(id))) throw new NotFoundError();
		if (ids.length !== parts.length) throw new ValidationError({ ids: 'error_invalid' });
		const changed = ids
			.map((id, sort) => ({ id, sort }))
			.filter(({ id, sort }) => priorSort.get(id) !== sort);
		if (changed.length) {
			await savePartOrder(tx, kind, event, changed);
			await recordAudit(
				tx,
				changed.map(({ id, sort }) =>
					auditPart(
						actor,
						event,
						kind,
						id,
						'updated',
						diffChanges({ sort: priorSort.get(id) }, { sort })
					)
				)
			);
		}
		return { ok: true };
	});
}
