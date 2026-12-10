<script lang="ts">
	import Field from './Field.svelte';
	import * as Select from './ui/select';
	let {
		label,
		value = $bindable(''),
		error,
		options,
		disabled = false,
		density = 'staff'
	}: {
		label: string;
		value?: string;
		error?: string;
		options: { value: string; label: string }[];
		disabled?: boolean;
		density?: 'staff' | 'member';
	} = $props();
	const id = $props.id();
</script>

<Field {id} {label} {error}>
	{#snippet children(props)}
		<Select.Root type="single" items={options} {disabled} bind:value>
			<Select.Trigger {...props}
				>{options.find((option) => option.value === value)?.label}</Select.Trigger
			>
			<Select.Content
				class={density === 'member' ? 'density-member max-w-[calc(100vw-2rem)]' : undefined}
			>
				{#each options as option (option.value)}<Select.Item
						{...option}
						class={density === 'member' ? 'min-h-12!' : undefined}
					/>{/each}
			</Select.Content>
		</Select.Root>
	{/snippet}
</Field>
