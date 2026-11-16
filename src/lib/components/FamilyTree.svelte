<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { m } from '$lib/paraglide/messages';
	import { COL, H, ROW, W, linesOf, type TreeLink, type TreeNode } from './family-tree';

	let { nodes, links, label }: { nodes: TreeNode[]; links: TreeLink[]; label: string } = $props();

	const ordered = $derived(
		[...nodes].sort((a, b) => a.generation - b.generation || a.column - b.column)
	);
	const width = $derived((Math.max(0, ...nodes.map((n) => n.column)) + 1) * COL);
	const height = $derived((Math.max(0, ...nodes.map((n) => n.generation)) + 1) * ROW);
	const lines = $derived(linesOf(nodes, links));

	let box: HTMLDivElement;
	onMount(() => {
		box
			.querySelector('[aria-current="true"]')
			?.scrollIntoView({ block: 'center', inline: 'center' });
	});
</script>

<div bind:this={box} class="max-h-[70dvh] overflow-auto" role="group" aria-label={label}>
	<div class="relative" style:width="{width}px" style:height="{height}px">
		<svg aria-hidden="true" class="absolute inset-0" {width} {height}>
			{#each lines as line, i (i)}
				<path
					d={line.d}
					fill="none"
					stroke="var(--rule)"
					stroke-width="1.5"
					stroke-dasharray={line.ended ? '4 4' : undefined}
				/>
			{/each}
		</svg>
		{#each ordered as n (n.key)}
			{@const style = `left:${n.column * COL}px;top:${n.generation * ROW}px;width:${W}px;height:${H}px`}
			{@const box = `absolute flex flex-col justify-center rounded-xl bg-surface px-3 text-sm ${n.root ? 'border-2 border-brand' : 'border border-border'}`}
			{#if n.personId}
				<a
					href={resolve(`/members/${n.personId}/tree`)}
					{style}
					class="{box} hover:bg-raised"
					aria-current={n.root ? 'true' : undefined}
				>
					<span class="truncate font-medium">{n.fullName}</span>
					<span class="flex gap-1 truncate text-xs text-muted">
						{#if n.memberCode}<span>{n.memberCode}</span>{/if}
						{#if !n.isMember}<span>{m.member_not_member()}</span>{/if}
						{#if n.deceased}<span>{m.members_deceased()}</span>{/if}
					</span>
				</a>
			{:else}
				<div {style} class="{box} text-muted">{m.tree_hidden_relative()}</div>
			{/if}
		{/each}
	</div>
</div>
