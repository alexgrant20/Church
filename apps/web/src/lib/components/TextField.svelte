<script lang="ts">
	import Field from './Field.svelte';
	import { Input } from './ui/input';
	let {
		label,
		value = $bindable(''),
		error,
		type = 'text',
		disabled = false
	}: {
		label: string;
		value?: string;
		error?: string;
		type?: 'text' | 'time' | 'url';
		disabled?: boolean;
	} = $props();
	const id = $props.id();
</script>

<Field {id} {label} {error}>
	{#snippet children(props)}
		<Input {...props} {type} {disabled} bind:value />
	{/snippet}
</Field>
