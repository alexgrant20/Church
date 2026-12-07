import { branchParams } from '@grii/shared';
import { api, ApiError, call } from '../../api/api';

export async function getBranch(id: string) {
	if (!branchParams.safeParse({ id }).success) throw new ApiError(404, 'error_not_found');
	return call(api.branches({ id }).get());
}

export type Branch = Awaited<ReturnType<typeof getBranch>>;
