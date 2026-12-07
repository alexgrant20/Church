<script lang="ts">
	import type { PageProps } from './$types';
	import { ApiError } from '$lib/api/api';
	import { getBranch } from '$lib/features/branches/branch';
	import BlockError from '$lib/components/BlockError.svelte';
	import BranchForm from '$lib/features/branches/BranchForm.svelte';
	import PageTitle from '$lib/components/PageTitle.svelte';
	import TextLink from '$lib/components/TextLink.svelte';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import { m } from '$lib/paraglide/messages.js';

	let { params }: PageProps = $props();
	let request = $derived(getBranch(params.id));
</script>

<svelte:head><title>{m.edit_branch()}</title></svelte:head>
<PageTitle title={m.edit_branch()} />
{#await request}
	<div
		role="status"
		aria-label={m.loading()}
		class="mx-auto mt-8 grid max-w-6xl items-start gap-4 min-[641px]:grid-cols-[minmax(0,9fr)_minmax(0,14fr)]"
	>
		<div class="grid gap-2"><Skeleton class="h-6 w-28" /><Skeleton class="h-5 w-3/4" /></div>
		<div class="bg-raised grid gap-4 rounded-2xl p-4">
			{#each Array(5).keys() as index (index)}
				<div class="grid gap-1.5">
					<Skeleton class="h-5 w-16" /><Skeleton class="h-10 w-full" />
				</div>
			{/each}
			<Skeleton class="h-8 w-16" />
		</div>
	</div>
{:then branch}
	{#key branch.id}<BranchForm {branch} />{/key}
{:catch error}
	{#if error instanceof ApiError && error.status === 404}
		<BlockError text={m.branch_not_found()} />
	{:else}
		<BlockError text={m.load_branch_error()} onretry={() => (request = getBranch(params.id))} />
	{/if}
	<TextLink href="/branches">{m.back_to_branches()}</TextLink>
{/await}
