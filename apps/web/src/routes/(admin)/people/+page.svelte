<script lang="ts">
	import { MediaQuery } from 'svelte/reactivity';
	import Search from '@lucide/svelte/icons/search';
	import { hasAdminRole } from '$lib/api/staff-access';
	import { api, call } from '$lib/api/api';
	import { session } from '$lib/api/session.svelte';
	import DataTable from '$lib/components/DataTable.svelte';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import Field from '$lib/components/Field.svelte';
	import InfiniteList from '$lib/components/InfiniteList.svelte';
	import PageTitle from '$lib/components/PageTitle.svelte';
	import PeopleRow from '$lib/features/people/PeopleRow.svelte';
	import TextLink from '$lib/components/TextLink.svelte';
	import { Button, buttonVariants } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { m } from '$lib/paraglide/messages.js';

	const writable = $derived(hasAdminRole(session.actor?.roles ?? []));
	const phone = new MediaQuery('max-width: 640px');
	const desktop = new MediaQuery('min-width: 1100px');
	const columns = $derived([
		{ label: m.name(), width: phone.current ? undefined : desktop.current ? '30%' : '38%' },
		...(phone.current
			? []
			: [
					{ label: m.member_id() },
					{ label: m.sex() },
					{ label: m.birth_date() },
					{ label: m.relation() },
					...(desktop.current ? [{ label: m.city(), width: '20%' }] : [])
				]),
		{ label: m.actions(), width: '2.75rem', hiddenLabel: true }
	]);

	let search = $state('');
	let query = $state('');
	$effect(() => {
		const value = search.trim();
		const timer = setTimeout(() => {
			query = value;
		}, 250);
		return () => clearTimeout(timer);
	});
	const filters = $derived({
		q: query || undefined,
		branchId: session.currentBranchId ?? undefined
	});
	function load(cursor: string | null) {
		return call(api.people.get({ query: { ...filters, cursor: cursor ?? undefined, limit: 50 } }));
	}
</script>

<svelte:head><title>{m.people()}</title></svelte:head>
<PageTitle title={m.people()} subtitle={session.currentBranchName ?? m.all_branches()}>
	{#snippet actions()}
		{#if writable}
			<TextLink href="/people/new" class={buttonVariants({ variant: 'primary' }) + ' no-underline'}
				>{m.add_household()}</TextLink
			>
		{/if}
	{/snippet}
</PageTitle>

<div class="mt-6 mb-3 w-full max-w-70">
	<Field id="people-search" label={m.search_people()}>
		{#snippet children(props)}
			<div class="relative">
				<Search
					class="text-muted pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
					aria-hidden="true"
				/>
				<Input {...props} type="search" maxlength={255} bind:value={search} class="pl-9" />
			</div>
		{/snippet}
	</Field>
</div>

<InfiniteList
	{load}
	key={(person) => person.id}
	resetKey={filters}
	errorText={m.load_people_list_error()}
	columns={columns.map((column) => column.width ?? 'minmax(0, 1fr)')}
>
	{#snippet list(rows)}<DataTable label={m.people()} {columns} children={rows} />{/snippet}
	{#snippet row(person)}<PeopleRow
			{person}
			phone={phone.current}
			desktop={desktop.current}
			{writable}
		/>{/snippet}
	{#snippet empty()}
		{#if query}
			<EmptyState text={m.no_people_match()} />
			<Button variant="secondary" onclick={() => (search = '')}>{m.clear_search()}</Button>
		{:else}
			<EmptyState
				text={m.no_people_branch()}
				action={writable ? { label: m.add_household(), href: '/people/new' } : undefined}
			/>
		{/if}
	{/snippet}
</InfiniteList>
