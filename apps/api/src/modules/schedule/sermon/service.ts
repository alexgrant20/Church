import { branchParams, branchUpdateInput, sermonInput } from '@grii/shared';
import { z } from 'zod';
import { inTransaction } from '../../../db/client';
import { NotFoundError } from '../../../errors';
import { diffChanges } from '../../audit/diff';
import type { Actor } from '../../scope/actor';
import { checkVersion } from '../service/fields';
import { lockService, saveService } from '../service/repository';
import { auditService } from '../service/service';
import { openSermonIds, readSermon, speakerServices } from './repository';

const cursorKey = z.tuple([z.iso.datetime({ precision: 3 }), z.uuid()]);
const pageCursor = z.base64url('error_invalid').transform((value, ctx) => {
	try {
		return cursorKey.parse(JSON.parse(atob(value.replaceAll('-', '+').replaceAll('_', '/'))));
	} catch {
		ctx.addIssue({ code: 'custom', message: 'error_invalid' });
		return z.NEVER;
	}
});

export const myServicesQuery = z.object({
	when: z.enum(['upcoming', 'past'], 'error_invalid').default('upcoming'),
	limit: z.coerce
		.number('error_invalid')
		.int('error_invalid')
		.min(1, 'error_invalid')
		.max(100, 'error_invalid')
		.default(50),
	cursor: z.base64url('error_invalid').optional()
});
const parsedMyServicesQuery = myServicesQuery.extend({ cursor: pageCursor.optional() });

export const sermonPatch = sermonInput.extend({ updatedAt: branchUpdateInput.shape.updatedAt });

export async function myServices(actor: Actor, input: unknown) {
	const { when, limit, cursor } = parsedMyServicesQuery.parse(input);
	const rows = await speakerServices(actor, when, limit, cursor);
	const items = rows.slice(0, limit);
	const last = items.at(-1);
	const nextCursor =
		rows.length > limit && last
			? btoa(JSON.stringify([last.startsAt.toISOString(), last.id]))
					.replaceAll('+', '-')
					.replaceAll('/', '_')
					.replace(/=+$/, '')
			: null;
	return { items, nextCursor };
}

/** Which of these Services open for this person, as `getSermon` decides. */
export async function openSermons(actor: Actor, ids: string[]) {
	const rows = ids.length ? await openSermonIds(actor, ids) : [];
	return new Set(rows.map(({ id }) => id));
}

export async function getSermon(actor: Actor, id: string) {
	branchParams.parse({ id });
	const service = await readSermon(actor, id);
	if (!service) throw new NotFoundError();
	return service;
}

export async function editSermon(actor: Actor, id: string, input: unknown) {
	branchParams.parse({ id });
	const { updatedAt, ...fields } = sermonPatch.parse(input);
	return inTransaction(async (tx) => {
		const row = await lockService(tx, actor, id, true);
		if (!row) throw new NotFoundError();
		const before = row.service;
		checkVersion(before, updatedAt);
		const { summary, ...titles } = fields;
		const summaryChanged = summary !== undefined && summary !== before.summary;
		const diff = diffChanges(before, titles);
		if (!summaryChanged && !Object.keys(diff).length) return before;
		const after = await saveService(tx, before, {
			...titles,
			...(summaryChanged && { summary, summaryUpdatedAt: new Date() })
		});
		await auditService(tx, actor, after, 'summary_updated', {
			...diff,
			...(summaryChanged && { summary: { changed: true } })
		});
		return after;
	});
}
