import { mapErrorToHttp } from '$lib/server/errors';
import { getFamilyTree } from '$lib/server/modules/member/tree-service';
import type { PageServerLoad } from './$types';

// Reads only the id: a load that read the URL would re-run, and re-audit a cross-branch view.
export const load: PageServerLoad = async ({ params }) => {
	try {
		return { tree: await getFamilyTree(params.id) };
	} catch (err) {
		mapErrorToHttp(err);
	}
};
