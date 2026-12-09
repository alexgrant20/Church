<script lang="ts">
	import { Combobox } from 'bits-ui';
	import { MediaQuery, SvelteMap } from 'svelte/reactivity';
	import { m } from '$lib/paraglide/messages.js';
	import Field from './Field.svelte';
	import InfiniteList from './InfiniteList.svelte';
	import SkeletonRows from './SkeletonRows.svelte';
	import * as Sheet from './ui/sheet';

	type Option = { value: string; label: string; detail?: string };
	let {
		label,
		prompt,
		error,
		selected = $bindable(null),
		load
	}: {
		label: string;
		prompt: string;
		error?: string;
		selected?: Option | null;
		load: (
			query: string,
			cursor: string | null
		) => Promise<{ items: Option[]; nextCursor: string | null }>;
	} = $props();

	const id = $props.id();
	const phone = new MediaQuery('max-width: 640px');
	let sheet = $state(false),
		open = $state(false);
	let search = $state(''),
		query = $state('');
	const options = new SvelteMap<string, Option>();

	$effect(() => {
		const next = search.trim();
		const timer = setTimeout(() => {
			query = next;
		}, 250);
		return () => clearTimeout(timer);
	});

	async function loadPage(cursor: string | null) {
		const result = await load(query, cursor);
		for (const option of result.items) options.set(option.value, option);
		return result;
	}

	function choose(value: string) {
		selected = options.get(value) ?? null;
		search = query = '';
		sheet = false;
	}

	function edit(text: string) {
		search = text;
		open = true;
		if (!phone.current) selected = null;
	}
</script>

{#snippet picker()}
	<Field id={id + '-search'} {label} {error}>
		{#snippet children(props)}
			<Combobox.Root
				type="single"
				bind:open
				value={sheet ? '' : (selected?.value ?? '')}
				allowDeselect={false}
				onValueChange={choose}
			>
				<Combobox.Input
					{...props}
					class="ui-control w-full"
					defaultValue={sheet ? '' : (selected?.label ?? '')}
					autocomplete="off"
					maxlength={255}
					onclick={() => (open = true)}
					oninput={(event) => edit(event.currentTarget.value)}
				/>
				<Combobox.ContentStatic class="ui-popup max-h-52">
					{#if open}
						{#if search.trim() !== query}<SkeletonRows rows={2} columns={['1fr']} />
						{:else}
							<InfiniteList
								load={loadPage}
								key={(item) => item.value}
								resetKey={query}
								errorText={m.speakers_load_error()}
							>
								{#snippet row(item)}
									<Combobox.Item
										value={item.value}
										label={item.label}
										class="ui-option grid gap-0 wrap-anywhere"
									>
										<span
											>{item.label}{#if item.detail}<small class="text-muted block"
													>{item.detail}</small
												>{/if}</span
										>
									</Combobox.Item>
								{/snippet}
								{#snippet empty()}<p class="p-2">{m.no_matches()}</p>{/snippet}
							</InfiniteList>
						{/if}
					{/if}
				</Combobox.ContentStatic>
			</Combobox.Root>
		{/snippet}
	</Field>
{/snippet}

{#if phone.current}
	<Sheet.Root
		bind:open={sheet}
		onOpenChange={(next) => {
			open = next;
			search = query = '';
		}}
	>
		<Field id={id + '-trigger'} {label} {error}>
			{#snippet children(props)}
				<Sheet.Trigger {...props} class="ui-control w-full text-start"
					>{selected?.label || prompt}</Sheet.Trigger
				>
			{/snippet}
		</Field>
		<Sheet.Content class="remote-select-sheet" aria-describedby={undefined}>
			<Sheet.Title>{prompt}</Sheet.Title>
			{@render picker()}
		</Sheet.Content>
	</Sheet.Root>
{:else}
	{@render picker()}
{/if}

<style>
	:global(.ui-sheet.remote-select-sheet) {
		inset: 0;
		height: 100dvh;
		max-height: none;
		align-content: start;
		border-radius: 0;
	}
	:global(.remote-select-sheet .ui-popup) {
		max-height: 65dvh;
	}
</style>
