<script lang="ts">
	import { financeCategoryKinds } from '@grii/shared';
	import { m } from '$lib/paraglide/messages.js';
	import BlockError from '$lib/components/BlockError.svelte';
	import SkeletonRows from '$lib/components/SkeletonRows.svelte';
	import StaffSheet from '$lib/components/StaffSheet.svelte';
	import StatusPill from '$lib/components/StatusPill.svelte';
	import { Button } from '$lib/components/ui/button';
	import CategoryForm from './CategoryForm.svelte';
	import { categoryKindLabels, getCategories, type Category } from './finance';

	let { open = $bindable(false) }: { open?: boolean } = $props();
	let selected = $state<Category | null>(null);
	let revision = $state(0);
	const loading = $derived.by(() => {
		void revision;
		return getCategories();
	});
	const ofKind = (items: Category[], kind: Category['kind']) =>
		items
			.filter((item) => item.kind === kind)
			.sort((a, b) => Number(a.archived) - Number(b.archived));

	// A sheet opened from the page title is always for a new category.
	function show(next: boolean) {
		open = next;
		if (!next) selected = null;
	}
	function saved() {
		show(false);
		revision++;
	}
</script>

{#await loading}
	<SkeletonRows rows={6} columns={['minmax(0, 1fr)']} />
{:then items}
	{#each financeCategoryKinds as kind (kind)}
		<section>
			<h2 class="border-rule border-b py-2 text-base font-semibold">
				{categoryKindLabels[kind]()}
			</h2>
			{#each ofKind(items, kind) as item (item.id)}
				<Button
					variant="tertiary"
					class="border-rule min-h-12 w-full justify-start rounded-none border-x-0 border-t-0 border-b px-0 py-2 text-start [&>span]:w-full [&>span]:justify-between"
					onclick={() => {
						selected = item;
						open = true;
					}}
				>
					<span class={['wrap-anywhere', item.archived && 'text-muted']}>{item.name}</span>
					{#if item.archived}<StatusPill
							tone="neutral"
							label={m.finance_category_archived()}
						/>{/if}
				</Button>
			{:else}
				<p class="py-3">{m.finance_no_categories()}</p>
			{/each}
		</section>
	{/each}
{:catch}
	<BlockError text={m.finance_categories_error()} onretry={() => revision++} />
{/await}

<StaffSheet bind:open={() => open, show} title={selected?.name ?? m.finance_new_category()}>
	{#if open}<CategoryForm item={selected} {saved} />{/if}
</StaffSheet>
