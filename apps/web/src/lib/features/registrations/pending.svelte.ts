import { api, call } from '$lib/api/api';
import { session } from '$lib/api/session.svelte';
import { hasAdminRole } from '$lib/api/staff-access';

type Stored = {
	personId: string;
	branchId: string | null;
	registrations: number;
	loginRequests: number;
};

class Pending {
	// The owner and the branch are kept with the numbers, so they never stand for someone else's.
	private stored = $state<Stored | null>(null);
	private revision = 0;

	private get current() {
		const { stored } = this;
		return stored?.personId === session.actor?.personId &&
			stored?.branchId === session.currentBranchId
			? stored
			: null;
	}

	get registrations() {
		return this.current?.registrations ?? 0;
	}

	get loginRequests() {
		return this.current?.loginRequests ?? 0;
	}

	get total() {
		return this.registrations + this.loginRequests;
	}

	/** A failure shows no number and no message, and never sends anyone to sign in. */
	async refresh() {
		const { actor, currentBranchId: branchId } = session;
		if (!actor || !hasAdminRole(actor.roles)) return;
		const revision = ++this.revision;
		const query = { branchId: branchId ?? undefined };
		const count = await call(api.registrations['pending-count'].get({ query }), true).catch(
			() => null
		);
		if (revision === this.revision)
			this.stored = count && { personId: actor.personId, branchId, ...count };
	}
}

export const pending = new Pending();
