<script lang="ts">
	import ServiceCard from '$lib/components/ServiceCard.svelte';
	import AnnouncementCard from '$lib/components/AnnouncementCard.svelte';
	import PlanningGrid from '$lib/features/schedule/PlanningGrid.svelte';
	import { serviceDay, serviceHours, type ServiceCardData } from '$lib/components/service-format';
	import { m } from '$lib/paraglide/messages.js';

	const timeZone = 'Asia/Jakarta';
	const service: ServiceCardData = {
		startsAt: '2026-12-13T01:00:00Z',
		endsAt: '2026-12-13T03:00:00Z',
		name: m.sample_long_service(),
		location: m.sample_long_location(),
		language: 'id',
		speaker: { name: m.sample_long_speaker(), visiting: true }
	};
	const columns = Array.from({ length: 7 }, (_, index) => ({
		name:
			index === 0
				? service.name
				: m.sample_service_number({ number: new Intl.NumberFormat('en').format(index + 1) }),
		detail:
			index === 0 && service.location
				? service.location
				: serviceHours(service.startsAt, service.endsAt, timeZone)
	}));
	const rows = Array.from({ length: 13 }, (_, index) => ({
		date: serviceDay(new Date(Date.UTC(2026, 11, 13 + index * 7)), timeZone),
		cells: columns.map((_, column) => ({
			speaker: column === 0 ? service.speaker : null,
			worshipLeader: column === 0 ? m.sample_budi() : null,
			status: 'draft' as const,
			joint: false,
			editable: true
		}))
	}));
	let selection = $state('');
</script>

<section id="service-card" class="guide-section">
	<h2 class="font-semibold">{m.service_card_example()}</h2>
	<ServiceCard {service} {timeZone} density="member" />
</section>

<section id="announcement-card" class="guide-section">
	<h2 class="font-semibold">{m.announcement_card_example()}</h2>
	<AnnouncementCard
		title={m.sample_announcement_title()}
		body={m.sample_announcement_body()}
		eventDate="2026-12-19"
		density="member"
	/>
</section>

<section id="grid-cell" class="guide-section">
	<h2 class="font-semibold">{m.planning_grid()}</h2>
	<div class="grid min-w-0 gap-2">
		<PlanningGrid
			{columns}
			{rows}
			open={(row, column) =>
				(selection = m.sample_grid_selected({
					date: rows[row].date,
					service: columns[column].name
				}))}
		/>
		{#if selection}<p role="status">{selection}</p>{/if}
	</div>
</section>
