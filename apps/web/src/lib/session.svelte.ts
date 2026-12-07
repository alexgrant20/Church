import { api, call } from './api';

export type Me = NonNullable<Awaited<ReturnType<typeof api.auth.me.get>>['data']>;

class Session {
	actor = $state<Me | null>(null);
	currentBranchId = $state<string | null>(null);
	private revision = 0;

	async load() {
		const revision = ++this.revision;
		const actor = await call(api.auth.me.get());
		// A late response must not restore an actor after sign-out.
		if (revision !== this.revision) return;
		this.actor = actor;
		if (
			!actor.roles.some(({ role }) => role === 'superadmin') &&
			!actor.roles.some(({ branchId }) => branchId === this.currentBranchId)
		) {
			this.currentBranchId = actor.roles[0]?.branchId ?? null;
		}
	}

	clear() {
		this.revision++;
		this.actor = null;
		this.currentBranchId = null;
	}
}

export const session = new Session();
