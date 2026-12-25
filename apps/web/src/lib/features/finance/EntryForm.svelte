<script lang="ts">
	import { untrack } from 'svelte';
	import {
		financeEntryInput,
		financePlaces,
		formatMoney,
		toMinor,
		type Currency,
		monthOf
	} from '@grii/shared';
	import { ApiError, call, errorText } from '$lib/api/api';
	import { m } from '$lib/paraglide/messages.js';
	import { focusFirstInvalid, issueFields, type FieldErrors } from '$lib/utils/form';
	import { moneyInput } from '$lib/utils/money';
	import BlockError from '$lib/components/BlockError.svelte';
	import ChoiceField from '$lib/components/ChoiceField.svelte';
	import ConfirmAction from '$lib/components/ConfirmAction.svelte';
	import DateField from '$lib/components/DateField.svelte';
	import TextField from '$lib/components/TextField.svelte';
	import { Button } from '$lib/components/ui/button';
	import { toast } from '$lib/components/ui/sonner';
	import CategoryField from './CategoryField.svelte';
	import ReceiptField from './ReceiptField.svelte';
	import { entryApi, financeApi, placeLabels, type Entry, type Finance } from './finance';

	let {
		branchId,
		book,
		currency,
		today,
		entry,
		saved
	}: {
		branchId: string;
		book: NonNullable<Finance['book']>;
		currency: Currency;
		today: string;
		entry?: Entry;
		saved: (date?: string) => void;
	} = $props();
	const first = untrack(() => entry);
	const readOnly = untrack(
		() => !!entry && !!book.closedThrough && monthOf(entry.date) <= book.closedThrough
	);
	let kind = $state<string>(first?.kind ?? 'expense');
	let date = $state(first?.date ?? untrack(() => today));
	let categoryId = $state(first?.categoryId ?? '');
	let amount = $state(
		first
			? moneyInput(
					first.amount,
					untrack(() => currency)
				)
			: ''
	);
	let place = $state<string>(first?.place ?? 'cash');
	let toPlace = $state<string>(first?.toPlace ?? 'bank');
	let note = $state(first?.note ?? '');
	let receipt = $state<Blob | null>();
	let errors = $state<FieldErrors>({});
	let failure = $state('');
	let busy = $state(false);
	let removing = $state(false);
	let form: HTMLFormElement;
	const places = $derived(financePlaces.map((value) => ({ value, label: placeLabels[value]() })));

	async function saveReceipt(id: string) {
		if (receipt === undefined || kind !== 'expense') return;
		try {
			await call(
				receipt
					? entryApi(id).receipt.put({
							photo: new File([receipt], 'receipt.jpg', { type: 'image/jpeg' })
						})
					: entryApi(id).receipt.delete()
			);
		} catch {
			// The transaction itself is saved, so saving it again would record it twice.
			toast.error(m.finance_receipt_failed());
		}
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (busy) return;
		errors = {};
		failure = '';
		const parsed = financeEntryInput.safeParse({
			kind,
			date,
			amount: toMinor(amount, currency),
			place,
			note: note.trim() || null,
			...(kind === 'transfer' ? { toPlace } : { categoryId })
		});
		if (!parsed.success) {
			errors = issueFields(parsed.error);
			return focusFirstInvalid(form);
		}
		busy = true;
		try {
			const { id } = await call(
				entry
					? entryApi(entry.id).put({
							...parsed.data,
							updatedAt: new Date(entry.updatedAt).toISOString()
						})
					: financeApi(branchId).entries.post(parsed.data)
			);
			await saveReceipt(id);
			toast.success(m.finance_saved());
			saved(date);
		} catch (error) {
			if (error instanceof ApiError && error.fields) errors = error.fields;
			else failure = errorText(error);
		} finally {
			busy = false;
			if (Object.keys(errors).length) await focusFirstInvalid(form);
		}
	}

	async function remove() {
		if (!entry) return;
		await call(entryApi(entry.id).delete());
		toast.success(m.finance_removed());
		saved();
	}
</script>

{#snippet placeField(label: string)}
	<ChoiceField
		{label}
		options={places}
		bind:value={place}
		error={errors.place}
		disabled={busy || readOnly}
	/>
{/snippet}

<form bind:this={form} class="grid gap-4" novalidate onsubmit={submit}>
	{#if readOnly}<p>{m.finance_read_only()}</p>{/if}
	<fieldset disabled={busy || readOnly} class="grid min-w-0 gap-4">
		{#if !entry}
			<ChoiceField
				label={m.finance_kind()}
				options={[
					{ value: 'expense', label: m.finance_expense() },
					{ value: 'income', label: m.finance_income() },
					{ value: 'transfer', label: m.finance_move() }
				]}
				bind:value={() => kind, (next) => ((kind = next), (categoryId = ''))}
				disabled={busy}
			/>
		{/if}
		<DateField
			label={m.finance_date()}
			max={today}
			bind:value={date}
			error={errors.date}
			disabled={busy || readOnly}
		/>
		{#if kind !== 'transfer'}
			<CategoryField
				{kind}
				current={first?.categoryId}
				bind:value={categoryId}
				error={errors.categoryId}
				disabled={busy || readOnly}
			/>
		{/if}
		<TextField
			label={m.finance_amount({ currency })}
			inputmode="decimal"
			bind:value={amount}
			error={errors.amount}
		/>
		{#if kind === 'transfer'}
			<div class="grid gap-4 min-[28rem]:grid-cols-2">
				{@render placeField(m.finance_from())}
				<ChoiceField
					label={m.finance_to()}
					options={places}
					bind:value={toPlace}
					error={errors.toPlace}
					disabled={busy || readOnly}
				/>
			</div>
		{:else}
			{@render placeField(kind === 'income' ? m.finance_received_in() : m.finance_paid_from())}
		{/if}
		<TextField label={m.finance_note()} bind:value={note} error={errors.note} />
	</fieldset>
	{#if kind === 'expense'}
		<ReceiptField {entry} bind:photo={receipt} disabled={busy} {readOnly} />
	{/if}
	{#if entry}<p class="text-muted text-xs">
			{m.finance_recorded_by({ name: entry.recordedBy })}
		</p>{/if}
	{#if failure}<BlockError text={failure} />{/if}
	{#if !readOnly}
		<div class="flex flex-wrap justify-between gap-2">
			<Button type="submit" loading={busy}>{m.save()}</Button>
			{#if entry}<Button variant="danger-outline" disabled={busy} onclick={() => (removing = true)}
					>{m.finance_remove()}</Button
				>{/if}
		</div>
	{/if}
</form>
{#if entry}<ConfirmAction
		bind:open={removing}
		title={m.finance_remove_title({ amount: formatMoney(entry.amount, currency) })}
		label={m.finance_remove()}
		run={remove}
	/>{/if}
