import { ForbiddenError, NotFoundError } from '../../errors';
import type { Actor } from '../scope/actor';
import { getAccessibleBranchIds } from '../scope/scope';

// The only place that decides who may use finance, so a later permission changes just this.
export function getFinanceBranchIds(actor: Actor): 'all' | string[] {
	return getAccessibleBranchIds(actor) === 'all' ? 'all' : [];
}

export function requireFinance(actor: Actor) {
	const ids = getFinanceBranchIds(actor);
	if (ids !== 'all' && !ids.length) throw new ForbiddenError();
	return ids;
}

export function assertFinanceBranch(actor: Actor, branchId: string) {
	const ids = requireFinance(actor);
	if (ids !== 'all' && !ids.includes(branchId)) throw new NotFoundError();
}
