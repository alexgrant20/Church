import { api, call } from '$lib/api/api';
import { session } from '$lib/api/session.svelte';
import { hasAdminRole } from '$lib/api/staff-access';
import { Latest } from '$lib/utils/latest.svelte';

const counts = new Latest(
	() => {
		const { actor, currentBranchId } = session;
		return actor && hasAdminRole(actor.roles) ? actor.personId + currentBranchId : null;
	},
	() => {
		const query = { branchId: session.currentBranchId ?? undefined };
		return call(api.registrations['pending-count'].get({ query }), true);
	}
);

/** The work waiting for an admin in the chosen branch. */
export const pending = {
	get registrations() {
		return counts.value?.registrations ?? 0;
	},
	get loginRequests() {
		return counts.value?.loginRequests ?? 0;
	},
	get total() {
		return this.registrations + this.loginRequests;
	},
	refresh: () => counts.refresh()
};
