import { offerForEvent } from '../waitlist/job';
import { eventInput, eventPageQuery, eventPatch } from '@grii/shared';
import { inTransaction, type Tx } from '../../../db/client';
import { ConflictError, NotFoundError, ValidationError } from '../../../errors';
import { createdDiff, diffChanges } from '../../audit/diff';
import { recordAudit } from '../../audit/record';
import type { Actor } from '../../scope/actor';
import {
	assertBranchInScope,
	assertBranchReadable,
	getAccessibleBranchIds,
	getReadableBranchIds
} from '../../scope/scope';
import { getSetting } from '../../settings/service';
import { eventExtras } from './parts-repository';
import {
	eventHasLiveBookings,
	eventParts,
	eventShares,
	findEvent,
	firstEventSessionDates,
	insertEvent,
	listEventRows,
	liveBranchIds,
	lockEvent,
	replaceEventShares,
	saveEvent,
	type EventRow
} from './repository';
import { validatePublish } from './publish';

export async function lockWritableEvent(tx: Tx, actor: Actor, id: string) {
	const row = await lockEvent(tx, id, getAccessibleBranchIds(actor));
	if (!row) throw new NotFoundError();
	return row;
}

export async function readableEvent(actor: Actor, id: string) {
	const row = await findEvent(id, getReadableBranchIds(actor));
	if (!row) throw new NotFoundError();
	return row;
}

export async function writableEvent(actor: Actor, id: string) {
	const row = await findEvent(id, getAccessibleBranchIds(actor));
	if (!row) throw new NotFoundError();
	return row;
}

export async function listBranchEvents(actor: Actor, branchId: string, query: unknown = {}) {
	assertBranchReadable(actor, branchId);
	if (!(await liveBranchIds([branchId])).length) throw new NotFoundError();
	const { cursor, limit } = eventPageQuery.parse(query);
	const scope = getReadableBranchIds(actor);
	const rows = await listEventRows(scope, branchId, limit, cursor);
	const items = rows.slice(0, limit);
	const dates = items.length
		? await firstEventSessionDates(
				items.map(({ id }) => id),
				scope
			)
		: [];
	const firstStarts = new Map(dates.map(({ id, firstStartsAt }) => [id, firstStartsAt]));
	const last = items.at(-1);
	return {
		items: items.map((item) => ({ ...item, firstStartsAt: firstStarts.get(item.id) ?? null })),
		nextCursor:
			last && rows.length > limit ? last.bookingClosesAt.toISOString() + '/' + last.id : null
	};
}

export async function getEventForStaff(actor: Actor, id: string) {
	const event = await readableEvent(actor, id);
	const [alsoBranchIds, parts, extras] = await Promise.all([
		eventShares(id),
		eventParts(id),
		eventExtras(event)
	]);
	return { ...event, alsoBranchIds, ...parts, ...extras };
}

async function validateShares(tx: Tx, branchId: string, input: string[]) {
	const ids = [...new Set(input)].filter((id) => id !== branchId).sort();
	if (ids.length && (await liveBranchIds(ids, tx)).length !== ids.length)
		throw new ValidationError({ alsoBranchIds: 'error_invalid' });
	return ids;
}

export async function createEvent(actor: Actor, input: unknown): Promise<{ id: string }> {
	const { branchId, alsoBranchIds, bookingOpensAt, bookingClosesAt, ...fields } =
		eventInput.parse(input);
	assertBranchInScope(actor, branchId);
	const currency = await getSetting('payments.currency', branchId);
	return inTransaction(async (tx) => {
		if (!(await liveBranchIds([branchId], tx)).length) throw new NotFoundError();
		const shares = await validateShares(tx, branchId, alsoBranchIds);
		const values = {
			...fields,
			branchId,
			currency,
			bookingOpensAt: new Date(bookingOpensAt),
			bookingClosesAt: new Date(bookingClosesAt)
		};
		const row = await insertEvent(tx, values);
		await replaceEventShares(tx, row.id, [], shares);
		await auditEvent(
			tx,
			actor,
			row,
			'created',
			createdDiff({ ...values, status: row.status, alsoBranchIds: shares })
		);
		return { id: row.id };
	});
}

export async function updateEvent(actor: Actor, id: string, input: unknown) {
	const { alsoBranchIds, bookingOpensAt, bookingClosesAt, ...patch } = eventPatch.parse(input);
	const quotaChanged = await inTransaction(async (tx) => {
		const before = await lockWritableEvent(tx, actor, id);
		const fields = {
			...patch,
			...(bookingOpensAt && { bookingOpensAt: new Date(bookingOpensAt) }),
			...(bookingClosesAt && { bookingClosesAt: new Date(bookingClosesAt) })
		};
		const next = { ...before, ...fields };
		if (fields.quota != null && fields.quota < before.heldCount)
			throw new ValidationError({ quota: 'error_below_held' });
		if (next.bookingOpensAt >= next.bookingClosesAt)
			throw new ValidationError({ bookingClosesAt: 'error_invalid' });
		if (before.status === 'published' && bookingClosesAt) await validatePublish(tx, next);
		const shares = alsoBranchIds && (await updateShares(tx, before, alsoBranchIds));
		const diff = { ...diffChanges(before, fields), ...shares };
		if (!Object.keys(diff).length) return false;
		await saveEvent(tx, before, { title: next.title, ...fields });
		await auditEvent(tx, actor, before, 'updated', diff);
		return 'quota' in diff;
	});
	if (quotaChanged) await offerForEvent(id);
	return { id };
}

async function updateShares(tx: Tx, row: EventRow, ids: string[]) {
	const before = await eventShares(row.id, tx);
	const after = await validateShares(tx, row.branchId, ids);
	await replaceEventShares(tx, row.id, before, after);
	return diffChanges({ alsoBranchIds: before }, { alsoBranchIds: after });
}

export function removeEvent(actor: Actor, id: string) {
	return inTransaction(async (tx) => {
		const row = await lockWritableEvent(tx, actor, id);
		if (await eventHasLiveBookings(tx, id)) throw new ConflictError('error_event_has_bookings');
		const fields = { deletedAt: new Date() };
		await saveEvent(tx, row, fields);
		await auditEvent(tx, actor, row, 'removed', diffChanges(row, fields));
		return { ok: true };
	});
}

export function publishEvent(actor: Actor, id: string) {
	return setStatus(actor, id, 'published');
}

export function unpublishEvent(actor: Actor, id: string) {
	return setStatus(actor, id, 'draft');
}

function setStatus(actor: Actor, id: string, status: EventRow['status']) {
	return inTransaction(async (tx) => {
		const row = await lockWritableEvent(tx, actor, id);
		if (row.status !== status) {
			if (status === 'published') await validatePublish(tx, row);
			else if (await eventHasLiveBookings(tx, id))
				throw new ConflictError('error_event_has_bookings');
			await saveEvent(tx, row, { status });
			await auditEvent(
				tx,
				actor,
				row,
				status === 'published' ? 'published' : 'unpublished',
				diffChanges(row, { status })
			);
		}
		return { id, status };
	});
}

export function auditEvent(tx: Tx, actor: Actor, row: EventRow, action: string, diff: object) {
	return recordAudit(tx, {
		actorPersonId: actor.personId,
		action: 'event.' + action,
		entityType: 'event',
		entityId: row.id,
		branchId: row.branchId,
		diff
	});
}
