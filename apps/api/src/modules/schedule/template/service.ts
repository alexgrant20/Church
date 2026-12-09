import { branchParams, templateInput } from '@grii/shared';
import { z } from 'zod';
import { inTransaction, type Tx } from '../../../db/client';
import { NotFoundError } from '../../../errors';
import { createdDiff, diffChanges } from '../../audit/diff';
import { recordAudit } from '../../audit/record';
import type { Actor } from '../../scope/actor';
import { assertBranchInScope } from '../../scope/scope';
import { activeBranch } from '../branch-repository';
import {
	dayBeforeToday,
	generateDrafts,
	insertTemplate,
	listTemplates,
	lockTemplate,
	removeDrafts,
	updateDrafts,
	updateTemplate
} from './repository';

async function prepareDrafts(tx: Tx, id?: string, actorPersonId: string | null = null) {
	const rows = await generateDrafts(tx, id);
	if (rows.length)
		await recordAudit(
			tx,
			rows.map(({ id, branchId, ...fields }) => ({
				actorPersonId,
				action: 'service.created',
				entityType: 'service',
				entityId: id,
				branchId,
				diff: createdDiff({ ...fields, status: 'draft' })
			}))
		);
	return rows.length;
}

export function ensureDrafts(templateId?: string) {
	return inTransaction((tx) => prepareDrafts(tx, templateId));
}

export const templateListQuery = z.object({
	cursor: z.uuid('error_invalid').optional(),
	limit: z.coerce
		.number('error_invalid')
		.int('error_invalid')
		.min(1, 'error_invalid')
		.max(100, 'error_invalid')
		.default(50)
});

export async function getTemplates(actor: Actor, branchId: string, query: unknown) {
	branchParams.parse({ id: branchId });
	assertBranchInScope(actor, branchId);
	if (!(await activeBranch(actor, branchId))) throw new NotFoundError();
	const { cursor, limit } = templateListQuery.parse(query);
	const rows = await listTemplates(actor, branchId, limit, cursor);
	const items = rows.slice(0, limit);
	return { items, nextCursor: rows.length > limit ? items.at(-1)!.id : null };
}

export async function createTemplate(actor: Actor, branchId: string, input: unknown) {
	branchParams.parse({ id: branchId });
	assertBranchInScope(actor, branchId);
	const fields = templateInput.parse(input);
	return inTransaction(async (tx) => {
		const branch = await activeBranch(actor, branchId, tx);
		if (!branch) throw new NotFoundError();
		const template = await insertTemplate(tx, branchId, branch.timezone, {
			...fields,
			location: fields.location ?? null
		});
		await auditTemplate(tx, actor, template, 'created', createdDiff(fields));
		await prepareDrafts(tx, template.id, actor.personId);
		return (await lockTemplate(tx, actor, template.id))!.template;
	});
}

export async function editTemplate(actor: Actor, id: string, input: unknown) {
	branchParams.parse({ id });
	const fields = templateInput.parse(input);
	return inTransaction(async (tx) => {
		const row = await lockTemplate(tx, actor, id);
		if (!row) throw new NotFoundError();
		const fieldsToSave = {
			...fields,
			location: fields.location ?? null,
			startTime: fields.startTime + ':00'
		};
		const diff = diffChanges(row.template, fieldsToSave);
		if (Object.keys(diff).length) {
			const before = row.template;
			const weekdayChanged = before.weekday !== fields.weekday;
			const after = await updateTemplate(tx, before, {
				...fieldsToSave,
				...(weekdayChanged && { generatedUntil: dayBeforeToday(row.timezone) })
			});
			if (weekdayChanged) {
				await removeTemplateDrafts(tx, actor, before, new Date());
			} else {
				const drafts = await updateDrafts(tx, before, after, row.timezone);
				await auditDrafts(
					tx,
					actor,
					before.branchId,
					'updated',
					drafts.map(({ before, after }) => ({ id: after.id, diff: diffChanges(before, after) }))
				);
			}
			await auditTemplate(tx, actor, after, 'updated', diff);
		}
		await prepareDrafts(tx, id, actor.personId);
		return (await lockTemplate(tx, actor, id))!.template;
	});
}

export async function deleteTemplate(actor: Actor, id: string) {
	branchParams.parse({ id });
	return inTransaction(async (tx) => {
		const row = await lockTemplate(tx, actor, id);
		if (!row) throw new NotFoundError();
		const deletedAt = new Date();
		await updateTemplate(tx, row.template, { deletedAt });
		await removeTemplateDrafts(tx, actor, row.template, deletedAt);
		await auditTemplate(
			tx,
			actor,
			row.template,
			'removed',
			diffChanges(row.template, { deletedAt })
		);
		return { ok: true };
	});
}

async function removeTemplateDrafts(
	tx: Tx,
	actor: Actor,
	template: Parameters<typeof removeDrafts>[1],
	deletedAt: Date
) {
	const removed = await removeDrafts(tx, template, deletedAt);
	const diff = diffChanges({ deletedAt: null }, { deletedAt });
	await auditDrafts(
		tx,
		actor,
		template.branchId,
		'removed',
		removed.map(({ id }) => ({ id, diff }))
	);
}

function auditTemplate(
	tx: Tx,
	actor: Actor,
	template: { id: string; branchId: string },
	action: string,
	diff: object
) {
	return recordAudit(tx, {
		actorPersonId: actor.personId,
		entityType: 'service_template',
		action: 'service_template.' + action,
		entityId: template.id,
		branchId: template.branchId,
		diff
	});
}

async function auditDrafts(
	tx: Tx,
	actor: Actor,
	branchId: string,
	action: string,
	drafts: { id: string; diff: object }[]
) {
	const entries = drafts
		.filter(({ diff }) => Object.keys(diff).length)
		.map(({ id, diff }) => ({
			actorPersonId: actor.personId,
			action: 'service.' + action,
			entityType: 'service',
			entityId: id,
			branchId,
			diff
		}));
	if (entries.length) await recordAudit(tx, entries);
}
