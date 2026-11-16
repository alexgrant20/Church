import { mapErrorToHttp } from '$lib/server/errors';
import { familyTreeSettings, updateSetting } from '$lib/server/modules/settings/service';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async () => {
	try {
		return await familyTreeSettings();
	} catch (err) {
		mapErrorToHttp(err);
	}
};

export const actions: Actions = {
	update: async ({ request }) => {
		try {
			await updateSetting(Object.fromEntries(await request.formData()));
		} catch (err) {
			mapErrorToHttp(err);
		}
	}
};
