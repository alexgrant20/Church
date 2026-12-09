import { branchParams } from '@grii/shared';
import { z } from 'zod';
import { inTransaction } from '../../../db/client';
import { NotFoundError } from '../../../errors';
import { diffChanges } from '../../audit/diff';
import { recordAudit } from '../../audit/record';
import type { Actor } from '../../scope/actor';
import { assertBranchInScope } from '../../scope/scope';
import { activeBranch } from '../branch-repository';
import { notifyPublished } from '../speaker/mail';
import { publishDrafts } from './repository';

export const publishInput = z.object({
	ids: z
		.array(z.uuid('error_invalid'), 'error_invalid')
		.min(1, 'error_required')
		.max(500, 'error_invalid')
});

export async function publishServices(actor: Actor, branchId: string, input: unknown) {
	branchParams.parse({ id: branchId });
	assertBranchInScope(actor, branchId);
	const { ids } = publishInput.parse(input);
	return inTransaction(async (tx) => {
		const branch = await activeBranch(actor, branchId, tx);
		if (!branch) throw new NotFoundError();
		const rows = await publishDrafts(tx, actor, branchId, ids);
		if (rows.length) {
			const diff = diffChanges({ status: 'draft' }, { status: 'published' });
			await recordAudit(
				tx,
				rows.map(({ id }) => ({
					actorPersonId: actor.personId,
					action: 'service.published',
					entityType: 'service',
					entityId: id,
					branchId,
					diff
				}))
			);
			await notifyPublished(
				tx,
				rows.map((row) => ({ ...row, branchName: branch.name, timezone: branch.timezone }))
			);
		}
		return { published: rows.length, skipped: ids.length - rows.length };
	});
}
