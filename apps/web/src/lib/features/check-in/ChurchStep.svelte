<script lang="ts">
	import { api, call } from '$lib/api/api';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import InfiniteList from '$lib/components/InfiniteList.svelte';
	import TextField from '$lib/components/TextField.svelte';
	import { Button } from '$lib/components/ui/button';
	import { m } from '$lib/paraglide/messages.js';

	let { onchoose }: { onchoose: (code: string) => void } = $props();
	let query = $state('');
	const search = $derived(query.trim());
	const last = localStorage.getItem('grii.checkInBranch');

	function branches(q: string, cursor?: string) {
		return call(api['check-in'].branches.get({ query: { q, cursor } }));
	}
	async function load(cursor: string | null) {
		const q = search;
		const [page, remembered] = await Promise.all([
			branches(q, cursor ?? undefined),
			!cursor && !q && last ? branches(last) : null
		]);
		const pinned = remembered?.items.find(({ code }) => code === last);
		return {
			...page,
			items: pinned ? [pinned, ...page.items.filter(({ code }) => code !== last)] : page.items
		};
	}
</script>

<h2 class="font-semibold">{m.choose_church()}</h2>
<TextField label={m.search_churches()} bind:value={query} />
<InfiniteList
	{load}
	resetKey={search}
	key={(branch) => branch.code}
	errorText={m.load_branches_error()}
>
	{#snippet list(rows)}<ul class="grid list-none gap-2 p-0">{@render rows()}</ul>{/snippet}
	{#snippet row(branch)}
		<li>
			<Button
				variant="secondary"
				class="min-h-12 w-full justify-start text-start whitespace-normal"
				onclick={() => onchoose(branch.code)}>{branch.name}</Button
			>
		</li>
	{/snippet}
	{#snippet empty()}<EmptyState text={m.church_no_matches()} />{/snippet}
</InfiniteList>
