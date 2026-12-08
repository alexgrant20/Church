import { inTransaction, type Tx } from '../../../db/client';
import { ConflictError } from '../../../errors';
import { recordAudit } from '../../audit/record';
import { newToken } from '../../auth/identifier';
import { getBranch } from '../../branch/service';
import type { Actor } from '../../scope/actor';
import { findByToken, findLiveLink, insertLink, revokeLiveLink } from './repository';

type LinkAction = 'registration_link.created' | 'registration_link.rotated';

// The token never goes into the audit diff: it is the link itself.
async function createLink(tx: Tx, actor: Actor, branchId: string, action: LinkAction) {
	const link = await insertLink(tx, {
		branchId,
		token: newToken(),
		createdByPersonId: actor.personId
	});
	if (!link) return undefined;
	await recordAudit(tx, {
		actorPersonId: actor.personId,
		action,
		entityType: 'registration_link',
		entityId: link.id,
		branchId,
		diff: {}
	});
	return link;
}

export async function getLink(actor: Actor, branchId: string) {
	await getBranch(actor, branchId);
	const link = await inTransaction(
		async (tx) =>
			(await findLiveLink(tx, branchId)) ??
			(await createLink(tx, actor, branchId, 'registration_link.created'))
	);
	// A concurrent first read created it; read the winner's link.
	const live = link ?? (await inTransaction((tx) => findLiveLink(tx, branchId)));
	return { token: live!.token, createdAt: live!.createdAt };
}

export async function rotateLink(actor: Actor, branchId: string) {
	await getBranch(actor, branchId);
	const link = await inTransaction(async (tx) => {
		await revokeLiveLink(tx, branchId);
		return createLink(tx, actor, branchId, 'registration_link.rotated');
	});
	// Another admin rotated at the same moment.
	if (!link) throw new ConflictError();
	return { token: link.token, createdAt: link.createdAt };
}

export function resolveLink(token: string) {
	return findByToken(token);
}
