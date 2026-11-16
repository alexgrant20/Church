import type { Transaction } from '$lib/server/db/client';
import { bumpMemberCodeCounter } from './repository';

export async function nextMemberCode(
	tx: Transaction,
	branch: { id: string; code: string },
	year: number
): Promise<string> {
	const n = await bumpMemberCodeCounter(tx, branch.id, year);
	return `${branch.code}-${year}-${String(n).padStart(5, '0')}`;
}
