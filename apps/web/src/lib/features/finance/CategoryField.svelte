<script lang="ts">
	import { onMount } from 'svelte';
	import { m } from '$lib/paraglide/messages.js';
	import BlockError from '$lib/components/BlockError.svelte';
	import ChoiceField from '$lib/components/ChoiceField.svelte';
	import { getCategories, type Category } from './finance';

	let {
		kind,
		current,
		value = $bindable(),
		error,
		disabled
	}: {
		kind: string;
		/** The saved category, which stays on offer after it is archived. */
		current?: string | null;
		value: string;
		error?: string;
		disabled: boolean;
	} = $props();
	let categories = $state<Category[]>();
	let failed = $state(false);
	const options = $derived(
		(categories ?? [])
			.filter((item) => item.kind === kind && (!item.archived || item.id === current))
			.map(({ id, name }) => ({ value: id, label: name }))
	);

	async function load() {
		failed = false;
		try {
			categories = await getCategories();
		} catch {
			failed = true;
		}
	}
	onMount(load);
</script>

<ChoiceField
	label={m.finance_category()}
	{options}
	bind:value
	error={error && 'error_required'}
	disabled={disabled || !categories}
/>
{#if failed}<BlockError text={m.finance_categories_error()} onretry={load} />{/if}
