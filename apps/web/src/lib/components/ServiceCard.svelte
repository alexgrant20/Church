<script lang="ts">
	import Avatar from './Avatar.svelte';
	import { m } from '$lib/paraglide/messages.js';
	import {
		serviceDay,
		serviceHours,
		serviceLanguage,
		type Density,
		type ServiceCardData
	} from './service-format';

	let {
		service,
		timeZone,
		density
	}: { service: ServiceCardData; timeZone: string; density: Density } = $props();
</script>

<article
	data-print-item
	class:density-member={density === 'member'}
	class="border-border bg-surface grid min-w-0 content-start gap-2 rounded-xl border p-4 wrap-anywhere"
>
	<p class="text-muted tabular-nums">
		<small
			>{m.service_date_time({
				date: serviceDay(service.startsAt, timeZone),
				time: serviceHours(service.startsAt, service.endsAt, timeZone)
			})}</small
		>
	</p>
	<h3 class="font-semibold">{service.name}</h3>
	<p class="text-muted">
		<small
			>{service.location
				? m.service_place_language({
						place: service.location,
						language: serviceLanguage(service.language)
					})
				: serviceLanguage(service.language)}</small
		>
	</p>
	{#if service.speaker}
		<div class="flex items-center gap-2">
			<Avatar
				name={service.speaker.name}
				src={service.speaker.photoUrl}
				size={density === 'member' ? 48 : 32}
			/>
			<div class="min-w-0">
				<p>{service.speaker.name}</p>
				{#if service.speaker.visiting}<small class="text-muted">{m.visiting_speaker()}</small>{/if}
			</div>
		</div>
	{/if}
</article>
