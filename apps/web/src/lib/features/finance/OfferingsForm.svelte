<script lang="ts">
	import { untrack } from 'svelte';
	import { offeringsInput, toMinor, type Currency, monthOf } from '@grii/shared';
	import { ApiError, call, errorText } from '$lib/api/api';
	import { m } from '$lib/paraglide/messages.js';
	import { focusFirstInvalid, issueFields, type FieldErrors } from '$lib/utils/form';
	import { moneyInput } from '$lib/utils/money';
	import BlockError from '$lib/components/BlockError.svelte';
	import DateField from '$lib/components/DateField.svelte';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import SkeletonRows from '$lib/components/SkeletonRows.svelte';
	import TextField from '$lib/components/TextField.svelte';
	import { Button } from '$lib/components/ui/button';
	import { toast } from '$lib/components/ui/sonner';
	import { financeApi, getOfferings, type Finance, type OfferingDay } from './finance';

	let {
		branchId,
		book,
		currency,
		today,
		date: startDate,
		saved
	}: {
		branchId: string;
		book: NonNullable<Finance['book']>;
		currency: Currency;
		today: string;
		date?: string;
		saved: (date: string) => void;
	} = $props();
	let date = $state(untrack(() => startDate ?? today));
	let day = $state<OfferingDay>();
	let amounts = $state<Record<string, { cash: string; bank: string }>>({});
	let failed = $state(false);
	let revision = $state(0);
	let errors = $state<FieldErrors>({});
	let failure = $state('');
	let busy = $state(false);
	let typed = false;
	let form: HTMLFormElement;
	const readOnly = $derived(!!date && !!book.closedThrough && monthOf(date) <= book.closedThrough);

	$effect(() => {
		void revision;
		day = undefined;
		failed = false;
		errors = {};
		failure = '';
		if (!date || date > today) return;
		let active = true;
		getOfferings(branchId, date).then(
			(next) => active && show(next),
			() => active && (failed = true)
		);
		return () => {
			active = false;
		};
	});

	const text = (amount: number | null) => (amount === null ? '' : moneyInput(amount, currency));

	function show(next: OfferingDay) {
		const recorded = next.items.some(({ cash, bank }) => cash !== null || bank !== null);
		// Correcting the date must not throw away the amounts that were just typed.
		if (recorded || !typed) {
			amounts = Object.fromEntries(
				next.items.map(({ categoryId, cash, bank }) => [
					categoryId,
					{ cash: text(cash), bank: text(bank) }
				])
			);
			typed = false;
		}
		for (const { categoryId } of next.items) amounts[categoryId] ??= { cash: '', bank: '' };
		day = next;
	}

	// Empty or zero means nothing was received; NaN fails the check below.
	function received(value: string) {
		const amount = value.trim() ? toMinor(value, currency) : 0;
		return amount === 0 ? null : (amount ?? NaN);
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (busy || !day) return;
		errors = {};
		failure = '';
		const parsed = offeringsInput.safeParse({
			version: day.version,
			amounts: day.items.map(({ categoryId }) => ({
				categoryId,
				cash: received(amounts[categoryId].cash),
				bank: received(amounts[categoryId].bank)
			}))
		});
		if (!parsed.success) {
			errors = issueFields(parsed.error);
			return focusFirstInvalid(form);
		}
		busy = true;
		try {
			await call(financeApi(branchId).offerings({ date }).put(parsed.data));
			toast.success(m.finance_offerings_saved());
			saved(date);
		} catch (error) {
			if (error instanceof ApiError && error.fields) errors = error.fields;
			else failure = errorText(error);
			if (error instanceof ApiError && error.status === 409) typed = false;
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
	onsubmit={submit}
	oninput={() => (typed = true)}
>
	<DateField
		label={m.finance_date()}
		max={today}
		bind:value={date}
		error={errors.date}
		disabled={busy}
	/>
	{#if day}
		<p class="text-muted">{readOnly ? m.finance_read_only() : m.finance_offerings_hint()}</p>
		{#each day.items as { categoryId, name }, index (categoryId)}
			<fieldset disabled={busy || readOnly} class="border-rule min-w-0 border-t pt-3">
				<legend class="float-left mb-2 w-full font-semibold wrap-anywhere">{name}</legend>
				<div class="clear-both grid gap-3 min-[22rem]:grid-cols-2">
					<TextField
						label={m.finance_cash_amount({ currency })}
						inputmode="decimal"
						bind:value={amounts[categoryId].cash}
						error={errors[`amounts.${index}.cash`]}
					/>
					<TextField
						label={m.finance_qris_amount({ currency })}
						inputmode="decimal"
						bind:value={amounts[categoryId].bank}
						error={errors[`amounts.${index}.bank`]}
					/>
				</div>
			</fieldset>
		{:else}
			<EmptyState
				text={m.finance_no_offering_categories()}
				action={{ label: m.finance_categories(), href: '/finance/categories' }}
			/>
		{/each}
		{#if failure}<BlockError text={failure} onretry={() => revision++} />{/if}
		{#if day.items.length && !readOnly}
			<div><Button type="submit" loading={busy}>{m.save()}</Button></div>
		{/if}
	{:else if failed}
		<BlockError text={m.finance_offerings_error()} onretry={() => revision++} />
	{:else if date && date <= today}
		<SkeletonRows rows={3} columns={['minmax(0, 1fr)', 'minmax(0, 1fr)']} />
	{/if}
</form>
