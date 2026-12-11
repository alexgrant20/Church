<script lang="ts">
	import Field from './Field.svelte';
	import { Input } from './ui/input';
	let {
		label,
		value = $bindable(''),
		error,
		inputmode,
		type = 'text',
		disabled = false
	}: {
		label: string;
		value?: string;
		error?: string;
		inputmode?: 'numeric' | 'decimal';
		type?: 'text' | 'time' | 'url' | 'datetime-local' | 'email' | 'tel' | 'search';
		disabled?: boolean;
	} = $props();
	const id = $props.id();
</script>

<Field {id} {label} {error}>
	{#snippet children(props)}
		<Input {...props} {type} {inputmode} {disabled} bind:value />
	{/snippet}
</Field>
