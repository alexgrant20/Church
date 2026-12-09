<script lang="ts">
	import { api, call } from '$lib/api/api';
	import { m } from '$lib/paraglide/messages.js';
	import { fieldError } from '$lib/utils/field-error';
	import Checkbox from '$lib/components/Checkbox.svelte';
	import InfiniteList from '$lib/components/InfiniteList.svelte';

	let {
		label,
		branchId,
		value = $bindable([]),
		error
	}: {
		label: string;
		branchId: string;
		value?: string[];
		error?: string;
	} = $props();
	const id = $props.id();

	async function load(cursor: string | null) {
		const page = await call(
			api.branches.options.get({ query: { cursor: cursor ?? undefined, limit: 50 } })
		);
		return { ...page, items: page.items.filter((item) => item.id !== branchId) };
	}
</script>

<fieldset aria-describedby={error ? id : undefined} class="min-w-0">
	<legend class="mb-1 font-medium">{label}</legend>
	<div class="border-border max-h-44 overflow-y-auto rounded-lg border px-2">
		<InfiniteList
			{load}
			key={(item) => item.id}
			resetKey={branchId}
			errorText={m.load_branches_error()}
		>
			{#snippet row(item)}
				<Checkbox
					label={item.name}
					checked={value.includes(item.id)}
					onchange={() => {
						value = value.includes(item.id)
							? value.filter((id) => id !== item.id)
							: [...value, item.id];
					}}
				/>
			{/snippet}
			{#snippet empty()}<p class="text-muted py-2">{m.no_other_branches()}</p>{/snippet}
		</InfiniteList>
	</div>
	{#if error}<small {id} class="text-negative">{fieldError(error)}</small>{/if}
</fieldset>
