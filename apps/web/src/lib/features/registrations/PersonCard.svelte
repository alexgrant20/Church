<script lang="ts">
	import { m } from '$lib/paraglide/messages.js';
	import StatusPill from '../../components/StatusPill.svelte';
	import FlagList from './FlagList.svelte';
	import PersonCompare from './PersonCompare.svelte';
	import { addressOf, personRows } from './person-rows';
	import type { DetailPerson } from './registrations';

	let { person }: { person: DetailPerson } = $props();
	const rows = $derived(
		Promise.all([
			addressOf(person.submitted),
			person.stored ? addressOf(person.stored) : Promise.resolve('')
		]).then(([submitted, stored]) => ({
			submitted: personRows(person.submitted, submitted),
			stored: person.stored ? personRows(person.stored, stored) : undefined
		}))
	);
</script>

<section class="border-border grid min-w-0 gap-3 rounded-xl border p-4">
	<div class="flex flex-wrap items-center gap-2">
		<h2 class="min-w-0 text-base wrap-anywhere">{person.submitted.fullName}</h2>
		{#if person.submitted.isRegistrant}
			<StatusPill tone="neutral" label={m.registrant_badge()} />
		{/if}
	</div>
	<FlagList flags={person.flags} />
	{#await rows then { submitted, stored }}
		{#if stored && person.stored}
			<PersonCompare
				name={person.stored.fullName}
				href={'/people/' + person.stored.id}
				{submitted}
				{stored}
			/>
		{:else}
			<dl class="grid gap-3 sm:grid-cols-2">
				{#each submitted as row (row.label)}
					<div class="wrap-anywhere">
						<dt class="text-muted text-xs">{row.label}</dt>
						<dd class={row.mono ? 'font-mono tabular-nums' : undefined}>{row.value}</dd>
					</div>
				{/each}
			</dl>
		{/if}
	{/await}
</section>
