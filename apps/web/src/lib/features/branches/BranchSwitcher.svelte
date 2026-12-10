<script lang="ts">
	import { onMount } from 'svelte';
	import { api, call } from '$lib/api/api';
	import { m } from '$lib/paraglide/messages.js';
	import { session, type BranchChoice, type Me } from '$lib/api/session.svelte';
	import BlockError from '../../components/BlockError.svelte';
	import * as Select from '../../components/ui/select';
	import { Skeleton } from '../../components/ui/skeleton';

	let {
		actor,
		superadmin,
		allowAll = true,
		allLabel = m.all_branches(),
		selection,
		onchoose = (branch) => session.chooseBranch(branch),
		...control
	}: {
		actor: Me;
		superadmin: boolean;
		allowAll?: boolean;
		allLabel?: string;
		selection?: BranchChoice | null;
		onchoose?: (branch: BranchChoice | null) => void;
		id?: string;
		'aria-invalid'?: true;
		'aria-describedby'?: string;
	} = $props();
	const selectedId = $derived(selection === undefined ? session.currentBranchId : selection?.id);
	const selectedName = $derived(
		selection === undefined ? session.currentBranchName : selection?.name
	);
	let pages = $state<BranchChoice[]>([]);
	let cursor = $state<string | null>(null);
	let busy = $state(false);
	let error = $state('');
	let open = $state(false);
	const branches = $derived(
		superadmin
			? pages
			: actor.roles.flatMap(({ branchId, branchName }) =>
					branchId && branchName ? [{ id: branchId, name: branchName }] : []
				)
	);
	const items = $derived([
		...(superadmin && allowAll ? [{ value: 'all', label: allLabel }] : []),
		...branches.map(({ id, name }) => ({ value: id, label: name }))
	]);
	const label = $derived(
		branches.find(({ id }) => id === selectedId)?.name ??
			selectedName ??
			(allowAll ? allLabel : m.choose_branch())
	);

	async function loadPage() {
		if (busy) return;
		busy = true;
		error = '';
		try {
			const page = await call(
				api.branches.get({ query: { limit: 50, cursor: cursor ?? undefined } })
			);
			pages.push(...page.items.map(({ id, name }) => ({ id, name })));
			cursor = page.nextCursor;
		} catch {
			open = false;
			error = m.load_branches_error();
		} finally {
			busy = false;
		}
	}

	onMount(() => {
		if (superadmin) void loadPage();
	});

	function nextPage(node: HTMLElement) {
		const observer = new IntersectionObserver(([entry]) => {
			if (entry.isIntersecting && cursor) void loadPage();
		});
		observer.observe(node);
		return { destroy: () => observer.disconnect() };
	}

	function choose(value: string) {
		onchoose(branches.find(({ id }) => id === value) ?? null);
	}
</script>

{#if error}
	<BlockError text={error} onretry={loadPage} />
{:else if busy && !pages.length}
	<div role="status" aria-label={m.loading()}><Skeleton class="h-10 w-full" /></div>
{:else if allowAll && branches.length < 2 && !cursor && !superadmin}
	<p class="px-3 py-2 font-medium wrap-anywhere">
		{(session.currentBranchId && branches[0]?.name) || allLabel}
	</p>
{:else}
	<Select.Root
		type="single"
		{items}
		value={selectedId ?? (allowAll ? 'all' : '')}
		onValueChange={choose}
		bind:open
	>
		<Select.Trigger {...control} aria-label={m.branch()} title={label}
			><span class="truncate">{label}</span></Select.Trigger
		>
		<Select.Content class="max-w-[min(24rem,calc(100vw-1rem))]">
			{#each items as item (item.value)}<Select.Item {...item} />{/each}
			{#if cursor}
				{#key cursor}<div class="h-px" aria-hidden="true" use:nextPage></div>{/key}
			{/if}
		</Select.Content>
	</Select.Root>
{/if}
