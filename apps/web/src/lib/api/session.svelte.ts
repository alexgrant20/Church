import { api, ApiError, call } from './api';

export type Me = NonNullable<Awaited<ReturnType<typeof api.auth.me.get>>['data']>;
export type BranchChoice = { id: string; name: string };

class Session {
	actor = $state<Me | null>(null);
	branchRevision = $state(0);
	private branch = $state<BranchChoice | null>(null);
	private revision = 0;

	get currentBranchId() {
		return this.branch?.id ?? null;
	}

	get currentBranchName() {
		return this.branch?.name;
	}

	branchSaved(branch: BranchChoice) {
		if (branch.id === this.currentBranchId) this.chooseBranch({ id: branch.id, name: branch.name });
		this.branchRevision++;
	}

	chooseBranch(branch: BranchChoice | null) {
		this.branch = branch;
		if (branch) {
			localStorage.setItem('grii-branch', branch.id);
			// The saved branch may be beyond the first page of the superadmin's options.
			localStorage.setItem('grii-branch-name', branch.name);
		} else {
			localStorage.removeItem('grii-branch');
			localStorage.removeItem('grii-branch-name');
		}
	}

	async load(allowGuest = false) {
		const revision = ++this.revision;
		const actor = await call(api.auth.me.get(), allowGuest).catch((error: unknown) => {
			if (allowGuest && error instanceof ApiError && error.status === 401) return null;
			throw error;
		});
		// A late response must not restore an actor after sign-out.
		if (revision !== this.revision || !actor) return;
		const id = localStorage.getItem('grii-branch');
		if (actor.roles.some(({ role }) => role === 'superadmin')) {
			const name = localStorage.getItem('grii-branch-name');
			this.chooseBranch(id && name ? { id, name } : null);
		} else {
			const role = actor.roles.find(({ branchId }) => branchId === id) ?? actor.roles[0];
			this.chooseBranch(
				role?.branchId && role.branchName ? { id: role.branchId, name: role.branchName } : null
			);
		}
		this.actor = actor;
	}

	clear() {
		this.revision++;
		this.actor = null;
		this.chooseBranch(null);
	}
}

export const session = new Session();
