<script lang="ts">
	import { m } from '$lib/paraglide/messages.js';
	import * as Tabs from '$lib/components/ui/tabs';
	import * as Table from '$lib/components/ui/table';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import BlockError from '$lib/components/BlockError.svelte';
	import SkeletonRows from '$lib/components/SkeletonRows.svelte';
	import StatusPill from '$lib/components/StatusPill.svelte';
	import Specimen from './Specimen.svelte';
	import { previewClass, type Preview } from './preview';

	let { preview, reset }: { preview: Preview; reset: () => void } = $props();
	let recovered = $state(false);
	const columns = ['minmax(0, 2fr)', 'minmax(0, 1fr)'];
	const people = [
		{ name: m.sample_name(), relation: m.head() },
		{ name: m.sample_second_name(), relation: m.spouse() },
		{ name: m.sample_long_name(), relation: m.child() }
	];
	const tones = ['positive', 'negative', 'warning', 'neutral'] as const;
	const labels = {
		positive: m.status_active,
		negative: m.status_suspended,
		warning: m.status_pending,
		neutral: m.status_unassigned
	};
</script>

<Specimen id="tabs" title={m.tabs()} {preview} {reset}>
	<Tabs.Root value="profile" class="w-full">
		<Tabs.List aria-label={m.people()}>
			<Tabs.Trigger value="profile" disabled={preview === 'disabled'} class={previewClass(preview)}
				>{m.profile()}</Tabs.Trigger
			>
			<Tabs.Trigger value="household" disabled={preview === 'disabled'}
				>{m.household()}</Tabs.Trigger
			>
		</Tabs.List>
		<Tabs.Content value="profile">{m.sample_name()}</Tabs.Content>
		<Tabs.Content value="household">{m.sample_second_name()}</Tabs.Content>
	</Tabs.Root>
</Specimen>

<Specimen id="table" title={m.table()} {preview} {reset} handles={['loading', 'empty', 'error']}>
	{#if preview === 'loading'}
		<div class="w-full"><SkeletonRows rows={3} {columns} /></div>
	{:else if preview === 'empty'}
		<EmptyState
			text={m.no_people()}
			action={{ label: m.view_fields(), href: '/styleguide#fields' }}
		/>
	{:else if preview === 'error'}
		<BlockError text={m.load_people_error()} onretry={reset} />
	{:else}
		<Table.Root aria-label={m.people()} class="table-fixed">
			<Table.Header
				><Table.Row>
					<Table.Head scope="col" class="w-2/3">{m.full_name()}</Table.Head>
					<Table.Head scope="col">{m.household_relation()}</Table.Head>
				</Table.Row></Table.Header
			>
			<Table.Body
				>{#each people as person (person.name)}
					<Table.Row
						><Table.Cell>{person.name}</Table.Cell><Table.Cell>{person.relation}</Table.Cell
						></Table.Row
					>
				{/each}</Table.Body
			>
		</Table.Root>
	{/if}
</Specimen>

<section id="states" class="guide-section">
	<h2>{m.states()}</h2>
	<div class="grid min-w-0 gap-5">
		<div>
			<h3>{m.loading()}</h3>
			<SkeletonRows rows={2} {columns} />
		</div>
		<div>
			<h3>{m.empty_state()}</h3>
			<EmptyState
				text={m.no_people()}
				action={{ label: m.view_fields(), href: '/styleguide#fields' }}
			/>
		</div>
		<div>
			<h3>{m.error_state()}</h3>
			{#if recovered}<p role="status" class="py-3">{m.sample_name()}</p>
			{:else}<BlockError text={m.load_people_error()} onretry={() => (recovered = true)} />{/if}
		</div>
	</div>
</section>

<Specimen id="pills" title={m.pills()} {preview} {reset}>
	<div class="flex flex-wrap gap-2">
		{#each tones as tone (tone)}<StatusPill {tone} label={labels[tone]()} />{/each}
	</div>
</Specimen>
