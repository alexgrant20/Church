import { api, call } from '$lib/api/api';
import { session } from '$lib/api/session.svelte';

export const listNotifications = (cursor: string | null) =>
	call(api.me.notifications.get({ query: { cursor: cursor ?? undefined, limit: 50 } }));

export type NotificationItem = Awaited<ReturnType<typeof listNotifications>>['items'][number];

class Notifications {
	// The owner is kept with the number, so nobody sees the number of the person before them.
	private stored = $state<{ personId: string; count: number } | null>(null);
	private revision = 0;

	get unread() {
		return this.stored && this.stored.personId === session.actor?.personId ? this.stored.count : 0;
	}

	/** A failure shows no number and no message, and never sends anyone to sign in. */
	async refresh() {
		const personId = session.actor?.personId;
		if (!personId) return;
		const revision = ++this.revision;
		const result = await call(api.me.notifications.unread.get(), true).catch(() => null);
		// Only the newest question counts; an older answer may arrive after it.
		if (revision === this.revision) this.stored = result && { personId, count: result.count };
	}

	async read(id: string) {
		// The page behind the line matters more than the mark, which can be made again.
		await call(api.me.notifications({ id }).read.post(), true).catch(() => {});
		await this.refresh();
	}

	async readUpTo(id: string) {
		await call(api.me.notifications.read.post({ upTo: id }));
		await this.refresh();
	}
}

export const notifications = new Notifications();
