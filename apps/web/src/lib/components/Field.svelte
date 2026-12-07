<script lang="ts">
	import type { Snippet } from 'svelte';
	import { Label } from './ui/label';
	import { fieldError } from '$lib/utils/field-error';

	type Control = { id: string; 'aria-describedby'?: string; 'aria-invalid'?: true };
	let {
		label,
		id,
		error,
		description,
		children
	}: {
		label: string;
		id: string;
		error?: string;
		description?: string;
		children: Snippet<[Control]>;
	} = $props();
	const describedBy = $derived(
		[description && `${id}-description`, error && `${id}-error`].filter(Boolean).join(' ') ||
			undefined
	);
</script>

<div class="grid min-w-0 gap-1.5">
	<Label for={id}>{label}</Label>
	{@render children({
		id,
		'aria-describedby': describedBy,
		'aria-invalid': error ? true : undefined
	})}
	{#if description}<small id="{id}-description">{description}</small>{/if}
	{#if error}<small class="text-negative" id="{id}-error">{fieldError(error)}</small>{/if}
</div>
