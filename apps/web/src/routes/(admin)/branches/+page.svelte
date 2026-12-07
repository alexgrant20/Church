<script lang="ts">
	import { MediaQuery } from 'svelte/reactivity';
	import { api, call } from '$lib/api/api';
	import DataTable from '$lib/components/DataTable.svelte';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import InfiniteList from '$lib/components/InfiniteList.svelte';
	import PageTitle from '$lib/components/PageTitle.svelte';
	import TextLink from '$lib/components/TextLink.svelte';
	import { buttonVariants } from '$lib/components/ui/button';
	import * as Table from '$lib/components/ui/table';
	import { m } from '$lib/paraglide/messages.js';
	import { session } from '$lib/api/session.svelte';

	const phone = new MediaQuery('max-width: 640px');
	const columns = $derived(
		phone.current
			? [{ label: m.name() }]
			: [
					{ label: m.branch_code(), width: '16%' },
					{ label: m.name(), width: '40%' },
					{ label: m.city() },
					{ label: m.time_zone() }
				]
	);

	function load(cursor: string | null) {
		return call(api.branches.get({ query: { cursor: cursor ?? undefined, limit: 50 } }));
	}
</script>

<svelte:head><title>{m.branches()}</title></svelte:head>
<PageTitle title={m.branches()}>
	{#snippet actions()}
		<TextLink href="/branches/new" class={buttonVariants({ variant: 'primary' }) + ' no-underline'}
			>{m.add_branch()}</TextLink
		>
	{/snippet}
</PageTitle>

<div class="mt-6">
	<InfiniteList
		{load}
		key={(branch) => branch.id}
		resetKey={session.actor?.personId}
		errorText={m.load_branches_error()}
		columns={columns.map((column) => column.width ?? 'minmax(0, 1fr)')}
	>
		{#snippet list(rows)}<DataTable label={m.branches()} {columns} children={rows} />{/snippet}
		{#snippet row(branch)}
			<Table.Row>
				{#if !phone.current}<Table.Cell class="font-mono">{branch.code}</Table.Cell>{/if}
				<Table.Cell>
					<div class="flex items-baseline justify-between gap-3">
						<TextLink
							href={'/branches/' + branch.id}
							title={branch.name}
							class="min-w-0 truncate font-medium">{branch.name}</TextLink
						>
						{#if phone.current}<span class="shrink-0 font-mono">{branch.code}</span>{/if}
					</div>
					{#if phone.current}<small
							>{m.branch_location({ city: branch.city, timezone: branch.timezone })}</small
						>{/if}
				</Table.Cell>
				{#if !phone.current}
					<Table.Cell>{branch.city}</Table.Cell><Table.Cell>{branch.timezone}</Table.Cell>
				{/if}
			</Table.Row>
		{/snippet}
		{#snippet empty()}
			<EmptyState
				text={m.no_branches()}
				action={{ label: m.add_branch(), href: '/branches/new' }}
			/>
		{/snippet}
	</InfiniteList>
</div>
