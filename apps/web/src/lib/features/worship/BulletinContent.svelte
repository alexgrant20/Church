<script lang="ts">
	import type { Bulletin } from '@grii/shared';
	import AnnouncementCard from '$lib/components/AnnouncementCard.svelte';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import ServiceCard from '$lib/components/ServiceCard.svelte';
	import TextLink from '$lib/components/TextLink.svelte';
	import { serviceDay } from '$lib/components/service-format';
	import { m } from '$lib/paraglide/messages.js';
	import SummaryEntry from './SummaryEntry.svelte';

	let { bulletin }: { bulletin: Bulletin } = $props();
	const days = $derived(
		Map.groupBy(bulletin.services, (service) =>
			serviceDay(service.startsAt, bulletin.branch.timezone, true)
		)
	);
</script>

<div data-print-content class="member-print bulletin-print grid gap-6">
	<section class="print-flow grid gap-3">
		<h2 class="text-xl font-semibold">{m.bulletin_services()}</h2>
		{#each days as [day, services] (day)}
			<div class="print-flow grid gap-2">
				<h3 class="text-muted font-medium">{day}</h3>
				{#each services as service (service.id)}
					<TextLink
						href={'/worship/' + service.id}
						class="print-flow hover:bg-raised rounded-xl no-underline [&>article]:bg-transparent"
					>
						<ServiceCard {service} timeZone={service.timezone} density="member" />
					</TextLink>
				{/each}
			</div>
		{:else}
			<EmptyState text={m.no_services_this_week()} />
		{/each}
	</section>
	<section class="print-flow grid gap-3">
		<h2 class="text-xl font-semibold">{m.bulletin_announcements()}</h2>
		{#each bulletin.announcements as announcement (announcement.id)}
			<AnnouncementCard {...announcement} density="member" />
		{:else}
			<EmptyState text={m.no_bulletin_announcements()} />
		{/each}
	</section>
	<section data-no-print class="grid gap-3">
		<h2 class="text-xl font-semibold">{m.bulletin_recent_summaries()}</h2>
		{#each bulletin.summaries as summary (summary.id)}
			<SummaryEntry {summary} />
		{:else}
			<EmptyState text={m.no_sermon_summaries()} />
		{/each}
	</section>
</div>

<style>
	@media print {
		.print-flow {
			display: block;
		}
		h2 {
			margin-block: 3mm 2mm;
		}
		h3 {
			margin-block-start: 1mm;
		}
		.bulletin-print :global([data-print-item]) {
			display: block;
			margin-block-end: 2mm;
			padding: 2mm 0;
			border: 0;
			border-block-end: 1px solid var(--rule);
			border-radius: 0;
		}
		.bulletin-print :global([data-print-item] [aria-hidden='true']) {
			display: none;
		}
	}
</style>
