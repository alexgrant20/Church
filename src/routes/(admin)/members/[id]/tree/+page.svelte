<script lang="ts">
	import { resolve } from '$app/paths';
	import { m } from '$lib/paraglide/messages';
	import FamilyTree from '$lib/components/FamilyTree.svelte';
	import StatusPill from '$lib/components/StatusPill.svelte';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	const t = $derived(data.tree);
</script>

<svelte:head><title>{m.tree_title()} · {t.root.fullName}</title></svelte:head>

<div class="flex flex-wrap items-start justify-between gap-3">
	<div class="min-w-0">
		<h1 class="text-[1.375rem] font-semibold">{m.tree_title()}</h1>
		<a href={resolve(`/members/${t.root.id}`)} class="text-xs text-muted hover:underline">
			{t.root.fullName}
		</a>
	</div>
	{#if t.access === 'cross'}<StatusPill tone="warning" label={m.member_view_only()} />{/if}
</div>

{#if t.truncated}
	<p class="mt-2 text-xs text-muted">{m.tree_truncated({ count: t.nodes.length })}</p>
{/if}

<div class="mt-4">
	<FamilyTree nodes={t.nodes} links={t.links} label={m.tree_label({ name: t.root.fullName })} />
</div>
