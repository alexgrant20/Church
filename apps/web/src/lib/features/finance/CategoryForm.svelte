<script lang="ts">
	import { untrack } from 'svelte';
	import { financeCategoryInput, financeCategoryKinds } from '@grii/shared';
	import { api, ApiError, call, errorText } from '$lib/api/api';
	import { m } from '$lib/paraglide/messages.js';
	import { focusFirstInvalid, issueFields, type FieldErrors } from '$lib/utils/form';
	import BlockError from '$lib/components/BlockError.svelte';
	import ChoiceField from '$lib/components/ChoiceField.svelte';
	import TextField from '$lib/components/TextField.svelte';
	import { Button } from '$lib/components/ui/button';
	import { toast } from '$lib/components/ui/sonner';
	import { categoryKindLabels, type Category } from './finance';

	let { item, saved }: { item: Category | null; saved: () => void } = $props();
	let kind = $state<string>(untrack(() => item?.kind ?? ''));
	let name = $state(untrack(() => item?.name ?? ''));
	let errors = $state<FieldErrors>({});
	let failure = $state('');
	let busy = $state(false);
	let form: HTMLFormElement;

	async function save(change: { name?: string; archived?: boolean }) {
		if (busy) return;
		errors = {};
		failure = '';
		const created = item ? undefined : financeCategoryInput.safeParse({ kind, name });
		if (created && !created.success) {
			errors = issueFields(created.error);
			return focusFirstInvalid(form);
		}
		busy = true;
		try {
			if (item) await call(api['finance-categories']({ id: item.id }).patch(change));
			else if (created) await call(api['finance-categories'].post(created.data));
			toast.success(m.finance_category_saved());
			saved();
		} catch (error) {
			if (error instanceof ApiError && error.fields) errors = error.fields;
			else failure = errorText(error);
		} finally {
			busy = false;
			if (Object.keys(errors).length) await focusFirstInvalid(form);
		}
	}
</script>

<form
	bind:this={form}
	class="grid gap-4"
	novalidate
	onsubmit={(event) => {
		event.preventDefault();
		void save({ name });
	}}
>
	<fieldset disabled={busy} class="grid min-w-0 gap-4">
		{#if !item}
			<ChoiceField
				label={m.finance_kind()}
				options={financeCategoryKinds.map((value) => ({
					value,
					label: categoryKindLabels[value]()
				}))}
				bind:value={kind}
				error={errors.kind}
				disabled={busy}
			/>
		{/if}
		<TextField label={m.finance_category_name()} bind:value={name} error={errors.name} />
	</fieldset>
	{#if failure}<BlockError text={failure} />{/if}
	<div class="flex flex-wrap justify-between gap-2">
		<Button type="submit" loading={busy}>{m.save()}</Button>
		{#if item}<Button
				variant="secondary"
				disabled={busy}
				onclick={() => save({ archived: !item.archived })}
				>{item.archived ? m.finance_restore() : m.finance_archive()}</Button
			>{/if}
	</div>
</form>
