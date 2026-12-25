<script lang="ts">
	import { untrack } from 'svelte';
	import { addMonths, cashbookInput, toMinor, monthOf } from '@grii/shared';
	import { ApiError, call, errorText } from '$lib/api/api';
	import { m } from '$lib/paraglide/messages.js';
	import { focusFirstInvalid, issueFields, type FieldErrors } from '$lib/utils/form';
	import { moneyInput } from '$lib/utils/money';
	import BlockError from '$lib/components/BlockError.svelte';
	import ChoiceField from '$lib/components/ChoiceField.svelte';
	import TextField from '$lib/components/TextField.svelte';
	import { Button } from '$lib/components/ui/button';
	import { toast } from '$lib/components/ui/sonner';
	import { financeApi, monthLabel, type Finance } from './finance';

	let { branchId, finance, saved }: { branchId: string; finance: Finance; saved: () => void } =
		$props();
	const { book, currency, today } = untrack(() => finance);
	const months = [
		...new Set([
			...Array.from({ length: 24 }, (_, back) => addMonths(monthOf(today), -back)),
			...(book ? [book.firstMonth] : [])
		])
	];
	let firstMonth = $state(book?.firstMonth ?? monthOf(today));
	let cash = $state(book ? moneyInput(book.openingCash, currency) : '');
	let bank = $state(book ? moneyInput(book.openingBank, currency) : '');
	let errors = $state<FieldErrors>({});
	let failure = $state('');
	let busy = $state(false);
	let form: HTMLFormElement;

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (busy) return;
		errors = {};
		failure = '';
		const parsed = cashbookInput.safeParse({
			firstMonth,
			openingCash: toMinor(cash, currency),
			openingBank: toMinor(bank, currency)
		});
		if (!parsed.success) {
			errors = issueFields(parsed.error);
			return focusFirstInvalid(form);
		}
		busy = true;
		try {
			await call(financeApi(branchId).put(parsed.data));
			toast.success(m.finance_start_saved());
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

<form bind:this={form} class="grid gap-4" novalidate onsubmit={submit}>
	<fieldset disabled={busy} class="grid min-w-0 gap-4">
		<ChoiceField
			label={m.finance_first_month()}
			options={months.map((value) => ({ value, label: monthLabel(value) }))}
			bind:value={firstMonth}
			error={errors.firstMonth}
			disabled={busy}
		/>
		<TextField
			label={m.finance_opening_cash({ currency })}
			inputmode="decimal"
			bind:value={cash}
			error={errors.openingCash}
		/>
		<TextField
			label={m.finance_opening_bank({ currency })}
			inputmode="decimal"
			bind:value={bank}
			error={errors.openingBank}
		/>
	</fieldset>
	{#if failure}<BlockError text={failure} onretry={() => form.requestSubmit()} />{/if}
	<div>
		<Button type="submit" loading={busy}>{book ? m.save() : m.finance_start()}</Button>
	</div>
</form>
