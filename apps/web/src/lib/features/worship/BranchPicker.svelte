<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import { m } from '$lib/paraglide/messages.js';
	import Field from '$lib/components/Field.svelte';
	import InfiniteList from '$lib/components/InfiniteList.svelte';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import * as Sheet from '$lib/components/ui/sheet';
	import { getBranches } from './public-api';
	import { chooseBranch, chosenBranch, churchReturn } from './worship';

	let query = $state('');
	const search = $derived(query.trim());
	let input = $state<HTMLInputElement | null>(null);
	const id = $props.id();
	const next = $derived(churchReturn(page.url.searchParams.get('next')));

	function select(code: string) {
		chooseBranch(code);
		void goto(resolve(next), { replaceState: true });
	}
</script>

<Sheet.Root
	open
	onOpenChange={(open) => {
		if (!open && chosenBranch()) void goto(resolve(next), { replaceState: true });
	}}
>
	<Sheet.Content
		class="density-member church-sheet"
		showCloseButton={!!chosenBranch()}
		escapeKeydownBehavior={chosenBranch() ? 'close' : 'ignore'}
		interactOutsideBehavior={chosenBranch() ? 'close' : 'ignore'}
		aria-describedby={undefined}
		onOpenAutoFocus={(event) => {
			event.preventDefault();
			input?.focus();
		}}
	>
		<Sheet.Title class="pr-12 text-xl font-semibold">{m.choose_church()}</Sheet.Title>
		<Field {id} label={m.search_churches()}>
			{#snippet children(control)}<Input
					{...control}
					bind:ref={input}
					bind:value={query}
				/>{/snippet}
		</Field>
		<InfiniteList
			load={(cursor) => getBranches(search, cursor)}
			resetKey={search}
			key={(branch) => branch.code}
			errorText={m.load_branches_error()}
		>
			{#snippet list(rows)}<ul class="grid list-none gap-2 p-0">{@render rows()}</ul>{/snippet}
			{#snippet row(branch)}
				<li>
					<Button
						variant="secondary"
						onclick={() => select(branch.code)}
						class="min-h-14 w-full justify-start text-start [&>span]:w-full [&>span]:justify-between"
					>
						{branch.name}<ChevronRight aria-hidden="true" />
					</Button>
				</li>
			{/snippet}
			{#snippet empty()}<EmptyState text={m.church_no_matches()} />{/snippet}
		</InfiniteList>
	</Sheet.Content>
</Sheet.Root>

<style>
	@media (width > 640px) {
		:global(.ui-sheet.church-sheet) {
			inset: 50% auto auto 50%;
			transform: translate(-50%, -50%);
			width: min(32rem, calc(100% - 2rem));
			border-radius: 1rem;
		}
		:global(.ui-sheet.church-sheet::before) {
			display: none;
		}
	}
</style>
