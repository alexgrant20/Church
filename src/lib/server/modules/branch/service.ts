import * as repo from './repository';
import { getAccessibleBranchIds } from './access';
import { NotFoundError, ValidationError } from '$lib/server/errors';
import { toPage, type Cursor } from '$lib/server/pagination';

export async function getBranch(id: string) {
	const branch = await repo.findBranchById(id);
	if (!branch) throw new NotFoundError('branch', id);
	return branch;
}

export async function listBranches() {
	return repo.listAccessibleBranches();
}

export async function searchBranches(input: { q: string; cursor: Cursor | null; limit: number }) {
	if (input.q.length > 100) throw new ValidationError('error_query_too_long');
	const accessible = getAccessibleBranchIds();
	if (accessible !== 'all' && accessible.length === 0) return { items: [], nextCursor: null };
	return toPage(
		await repo.searchBranches(input.q, input.cursor, input.limit),
		input.limit,
		(b) => b.name
	);
}
