<script lang="ts">
	import { m } from '$lib/paraglide/messages.js';
	import { getLocale } from '$lib/paraglide/runtime.js';
	import StatusPill from '$lib/components/StatusPill.svelte';
	import { Button } from '$lib/components/ui/button';
	import { announcementDates, type Announcement } from './announcements';

	let { item, today, onclick }: { item: Announcement; today: string; onclick: () => void } =
		$props();
	const status = $derived(
		item.showFrom > today ? 'upcoming' : item.showUntil < today ? 'ended' : 'current'
	);
	const count = $derived(item.alsoBranches.length);
</script>

<Button
	variant="tertiary"
	{onclick}
	class="border-rule min-h-12 w-full justify-start rounded-none border-x-0 border-t-0 border-b px-0 py-2 text-start [&>span]:w-full"
>
	<span
		class="grid w-full min-w-0 gap-1 wrap-anywhere sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_9rem] sm:items-center sm:gap-x-4"
	>
		<span class="block">
			<span class="block font-semibold">{item.title}</span>
			{#if item.eventDate}<span class="text-muted block text-xs"
					>{m.announcement_event_on({ date: announcementDates(item.eventDate) })}</span
				>{/if}
		</span>
		<span class="text-muted block text-xs tabular-nums">
			<span class="block">{announcementDates(item.showFrom, item.showUntil)}</span>
			{#if count}<span class="block">
					{count === 1
						? m.announcement_also_one()
						: m.announcement_also_many({ count: new Intl.NumberFormat(getLocale()).format(count) })}
				</span>{/if}
		</span>
		<span class="justify-self-start"
			><StatusPill
				tone={status === 'current' ? 'positive' : status === 'upcoming' ? 'warning' : 'neutral'}
				label={status === 'current'
					? m.announcement_current()
					: status === 'upcoming'
						? m.announcement_upcoming()
						: m.announcement_ended()}
			/></span
		>
	</span>
</Button>
