import { NotFoundError } from '../../errors';
import { publicBranch } from './repository';

export async function branchByCode(code: string) {
	const row = await publicBranch(code);
	if (!row) throw new NotFoundError();
	const { id, ...branch } = row;
	return { id, branch };
}
