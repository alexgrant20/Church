<script lang="ts">
	import { tick } from 'svelte';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import { m } from '$lib/paraglide/messages.js';
	import Field from '$lib/components/Field.svelte';
	import ServiceCard from '$lib/components/ServiceCard.svelte';
	import TextLink from '$lib/components/TextLink.svelte';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import * as Sheet from '$lib/components/ui/sheet';
	import PreviewMember from './PreviewMember.svelte';
	import {
		announcements,
		churches,
		church,
		previewUrl,
		sermon,
		services,
		timeZone
	} from './sample';

	let { guest, isolated }: { guest: boolean; isolated: boolean } = $props();
	let selectedChurch = $state<string>(church);
	let chooser = $state(true);
	let query = $state('');
	let search = $state<HTMLInputElement | null>(null);
	let change = $state<HTMLButtonElement | null>(null);
	const pickerId = $props.id();
	const filtered = $derived(
		churches.filter((name) => name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
	);

	async function open() {
		chooser = true;
		query = '';
		await tick();
		search?.focus();
	}

	async function select(name: string) {
		selectedChurch = name;
		chooser = false;
		await tick();
		change?.focus();
	}
</script>

{#snippet picker()}
	<Field id={pickerId} label={m.search_churches()}>
		{#snippet children(control)}<Input
				{...control}
				bind:ref={search}
				bind:value={query}
			/>{/snippet}
	</Field>
	{#if filtered.length}
		<ul class="m-0 grid list-none gap-2 p-0">
			{#each filtered as branch (branch)}
				<li>
					<Button
						variant="secondary"
						onclick={() => select(branch)}
						class="w-full justify-start text-start [&>span]:w-full [&>span]:justify-between"
					>
						{branch}<ChevronRight aria-hidden="true" />
					</Button>
				</li>
			{/each}
		</ul>
	{:else}<p class="text-muted" role="status">{m.church_no_matches()}</p>{/if}
{/snippet}

<PreviewMember title={selectedChurch} signedIn={!guest}>
	{#snippet actions()}
		{#if guest}
			<Button variant="tertiary" bind:ref={change} onclick={open} aria-expanded={chooser}
				>{m.change_church()}</Button
			>
		{/if}
	{/snippet}
	<div class="grid gap-5">
		<h1 class="text-2xl font-semibold">{m.nav_home()}</h1>
		{#if guest && chooser && !isolated}
			<section class="border-border bg-ground grid gap-3 rounded-xl border p-4">
				<div aria-hidden="true" class="bg-control mx-auto h-1 w-10 rounded-full"></div>
				<h2 class="text-xl font-semibold">{m.choose_church()}</h2>
				{@render picker()}
			</section>
		{/if}
		<section class="grid gap-2">
			<h2 class="font-semibold">{m.next_service()}</h2>
			<ServiceCard service={services[0]} {timeZone} density="member" />
		</section>
		<section class="preview-card grid gap-2">
			<h2 class="font-semibold">{m.weekly_bulletin()}</h2>
			<ul class="divide-rule m-0 list-none divide-y p-0">
				{#each announcements.slice(0, 3) as item (item.title)}
					<li class="py-2">{item.title}</li>
				{/each}
			</ul>
			<TextLink
				class="ui-button ui-primary min-h-14 w-full no-underline"
				href={previewUrl('bulletin')}>{m.see_bulletin()}</TextLink
			>
		</section>
		<section class="preview-card grid gap-2">
			<h2 class="font-semibold">{m.latest_sermon_summary()}</h2>
			<p class="font-medium">{sermon.title}</p>
			<small class="text-muted">{sermon.speaker.name}</small>
			<p class="line-clamp-2">{sermon.excerpt}</p>
			<TextLink class="preview-member-link" href={previewUrl('summary')}
				>{m.read_summary()}</TextLink
			>
		</section>
	</div>
	{#if guest && isolated}
		<Sheet.Root bind:open={chooser}>
			<Sheet.Content
				data-no-print
				class="density-member preview-church-sheet"
				aria-describedby={undefined}
				onOpenAutoFocus={(event) => {
					event.preventDefault();
					search?.focus();
				}}
			>
				<Sheet.Title class="pr-12 text-xl font-semibold">{m.choose_church()}</Sheet.Title>
				{@render picker()}
			</Sheet.Content>
		</Sheet.Root>
	{/if}
</PreviewMember>
