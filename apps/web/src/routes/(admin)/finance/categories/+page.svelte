<script lang="ts">
	import { m } from '$lib/paraglide/messages.js';
	import { Button } from '$lib/components/ui/button';
	import PageTitle from '$lib/components/PageTitle.svelte';
	import TextLink from '$lib/components/TextLink.svelte';
	import CategoryList from '$lib/features/finance/CategoryList.svelte';

	let open = $state(false);
</script>

<svelte:head><title>{m.finance_categories()}</title></svelte:head>

<div class="grid min-w-0 gap-4">
	<PageTitle title={m.finance_categories()} subtitle={m.all_branches()}>
		{#snippet actions()}
			<TextLink href="/finance">{m.finance()}</TextLink>
			<Button onclick={() => (open = true)}>{m.finance_new_category()}</Button>
		{/snippet}
	</PageTitle>
	<CategoryList bind:open />
</div>
