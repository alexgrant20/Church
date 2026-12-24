import { api, call } from '$lib/api/api';
import { session } from '$lib/api/session.svelte';
import { Latest } from '$lib/utils/latest.svelte';

export const listNotifications = (cursor: string | null) =>
	call(api.me.notifications.get({ query: { cursor: cursor ?? undefined, limit: 50 } }));

export type NotificationItem = Awaited<ReturnType<typeof listNotifications>>['items'][number];

const latest = new Latest(
	() => session.actor?.personId ?? null,
	() => call(api.me.notifications.unread.get(), true)
);

export const notifications = {
	get unread() {
		return latest.value?.count ?? 0;
	},
	/** The newest line there is, so an open list knows when it is behind. */
	get newest() {
		return latest.value?.newest ?? '';
	},
	refresh: () => latest.refresh(),
	/** Whether it was marked. A failure is silent: the page behind the line matters more. */
	async read(id: string) {
		const marked = await call(api.me.notifications({ id }).read.post(), true).then(
			() => true,
			() => false
		);
		await latest.refresh();
		return marked;
	},
	async readSeen(seen: string[]) {
		await call(api.me.notifications.read.post({ seen }));
		await latest.refresh();
	}
};
