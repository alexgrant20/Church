<script lang="ts">
	import { Combobox } from 'bits-ui';
	import CheckIcon from '@lucide/svelte/icons/check';
	import { m } from '$lib/paraglide/messages.js';
	import Field from './Field.svelte';
	import { matchItems, type SelectItem } from './search-select';

	const id = $props.id();
	let {
		label,
		items,
		value = $bindable(null),
		disabled = false,
		error,
		description,
		onblur
	}: {
		label: string;
		items: SelectItem[];
		value: string | null;
		disabled?: boolean;
		error?: string;
		description?: string;
		onblur?: () => void;
	} = $props();
	let query = $state('');
	let open = $state(false);
	const shown = $derived(matchItems(items, query));
	const chosen = $derived(items.find((item) => item.value === value)?.label ?? '');
	let input = $state<HTMLInputElement | null>(null);
	// Items often load after a value is set, so show the chosen label once they arrive.
	$effect(() => {
		if (input && !open && document.activeElement !== input) input.value = chosen;
	});
</script>

<Field {id} {label} {error} {description}>
	{#snippet children(props)}
		<Combobox.Root
			type="single"
			{items}
			{disabled}
			bind:open
			value={value ?? ''}
			onValueChange={(next) => (value = next || null)}
			onOpenChange={(open) => {
				if (!open) query = '';
			}}
		>
			<Combobox.Input
				{...props}
				class="ui-control w-full"
				bind:ref={input}
				defaultValue={chosen}
				oninput={(event) => {
					query = event.currentTarget.value;
					open = true;
				}}
				{onblur}
			/>
			<Combobox.Portal>
				<Combobox.Content
					class="ui-popup max-h-72 min-w-(--bits-combobox-anchor-width)"
					sideOffset={4}
				>
					{#each shown as item (item.value)}
						<Combobox.Item
							value={item.value}
							label={item.label}
							class="ui-option relative gap-2 pr-8"
						>
							{#snippet children({ selected })}
								<span class="min-w-0 flex-1 wrap-anywhere">{item.label}</span>
								{#if selected}<CheckIcon class="absolute right-2 size-4" />{/if}
							{/snippet}
						</Combobox.Item>
					{:else}
						<small class="block p-2">{m.no_matches()}</small>
					{/each}
				</Combobox.Content>
			</Combobox.Portal>
		</Combobox.Root>
	{/snippet}
</Field>
