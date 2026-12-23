<script lang="ts">
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import { m } from '$lib/paraglide/messages.js';
	import StatusPill from '$lib/components/StatusPill.svelte';
	import TextLink from '$lib/components/TextLink.svelte';
	import { serviceDay, staffServiceHours } from '$lib/components/service-format';
	import type { MyService } from './sermons';

	let { item, past, viewerZone }: { item: MyService; past: boolean; viewerZone?: string | null } =
		$props();
	const context = $derived(
		m.service_date_time({
			date: serviceDay(item.startsAt, item.branchTimezone),
			time: staffServiceHours(item.startsAt, item.endsAt, item.branchTimezone, viewerZone)
		})
	);
</script>

<TextLink
	href={'/my-services/' + item.id}
	class="border-rule hover:bg-raised grid min-h-12 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 border-b px-1 py-2 no-underline sm:grid-cols-[minmax(0,4fr)_minmax(0,3fr)_minmax(0,2fr)_10rem_1rem]"
>
	<span
		class="col-start-1 row-start-1 flex min-w-0 flex-wrap items-baseline gap-x-4 gap-y-1 sm:contents"
	>
		<span class="font-medium wrap-anywhere sm:col-start-1 sm:row-start-1">{item.name}</span>
		<span class="text-muted text-xs tabular-nums sm:col-start-2 sm:row-start-1">{context}</span>
	</span>
	<span
		class="col-start-1 row-start-2 flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 sm:contents"
	>
		<span class="text-muted text-xs wrap-anywhere sm:col-start-3 sm:row-start-1"
			>{item.branchName}</span
		>
		{#if past && !item.hasSummary}
			<span class="sm:col-start-4 sm:row-start-1"
				><StatusPill tone="warning" label={m.summary_missing()} /></span
			>
		{/if}
	</span>
	<ChevronRight
		aria-hidden="true"
		class="text-muted col-start-2 row-start-2 size-4 sm:col-start-5 sm:row-start-1"
	/>
</TextLink>
