import { ForbiddenError, NotFoundError } from '../../errors';
import type { Actor } from './actor';

export function getAccessibleBranchIds(actor: Actor): 'all' | string[] {
	const branchIds: string[] = [];
	for (const { role, branchId } of actor.roles) {
		if (role === 'superadmin') return 'all';
		if (role === 'branch_admin' && branchId !== null) branchIds.push(branchId);
	}
	return branchIds;
}

export function assertBranchInScope(actor: Actor, branchId: string): void {
	const accessible = getAccessibleBranchIds(actor);
	if (accessible !== 'all' && !accessible.includes(branchId)) throw new NotFoundError();
}

export function getCheckInBranchIds(actor: Actor): 'all' | string[] {
	const writable = getAccessibleBranchIds(actor);
	if (writable === 'all') return 'all';
	const usher = actor.roles.flatMap(({ role, branchId }) =>
		role === 'usher' && branchId !== null ? [branchId] : []
	);
	return [...new Set([...usher, ...writable])];
}

export function assertCheckInBranch(actor: Actor, branchIds: string[]): void {
	const scope = getCheckInBranchIds(actor);
	if (scope !== 'all' && !branchIds.some((id) => scope.includes(id))) throw new NotFoundError();
}

export function getReadableBranchIds(actor: Actor): 'all' | string[] {
	const writable = getAccessibleBranchIds(actor);
	if (writable === 'all') return 'all';
	const serving = actor.roles.flatMap(({ role, branchId }) =>
		role === 'pastor' && branchId !== null ? [branchId] : []
	);
	return [...new Set([...serving, ...writable])];
}

export function assertBranchReadable(actor: Actor, branchId: string): void {
	const readable = getReadableBranchIds(actor);
	if (readable !== 'all' && !readable.includes(branchId)) throw new NotFoundError();
}

export function isBranchAdminOrSuper(actor: Actor): boolean {
	const accessible = getAccessibleBranchIds(actor);
	return accessible === 'all' || accessible.length > 0;
}

export function requireSuperadmin(actor: Actor) {
	if (getAccessibleBranchIds(actor) !== 'all') throw new ForbiddenError();
}
