import { branchParams, staffListQuery } from '@grii/shared';
import type { Actor } from '../scope/actor';
import { assertBranchInScope } from '../scope/scope';
import { usherPage } from './list-repository';

export const ushersQuery = staffListQuery.extend({ branchId: branchParams.shape.id });

export async function listUshers(actor: Actor, branchId: string, cursor?: string, limit?: number) {
	const page = ushersQuery.parse({ branchId, cursor, limit });
	assertBranchInScope(actor, branchId);
	return usherPage(actor, branchId, page.cursor, Math.min(page.limit, 100));
}
