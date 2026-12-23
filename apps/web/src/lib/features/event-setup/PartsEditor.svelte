<script lang="ts" generics="T extends Part">
	import type { Currency } from '@grii/shared';
	import { api, ApiError, call } from '$lib/api/api';
	import { m } from '$lib/paraglide/messages.js';
	import { fieldError } from '$lib/utils/field-error';
	import ConfirmAction from '$lib/components/ConfirmAction.svelte';
	import StaffSheet from '$lib/components/StaffSheet.svelte';
	import { Button } from '$lib/components/ui/button';
	import { toast } from '$lib/components/ui/sonner';
	import ArrowUp from '@lucide/svelte/icons/arrow-up';
	import ArrowDown from '@lucide/svelte/icons/arrow-down';
	import { eventApi } from './setup-api';
	import PartForm from './PartForm.svelte';
	import type { Part, PartKind } from './part-fields';

	let {
		eventId,
		currency,
		timezone,
		kind,
		title,
		addLabel,
		items,
		saved,
		subtitle,
		warn,
		error
	}: {
		eventId: string;
		currency: Currency;
		timezone: string;
		kind: PartKind;
		title: string;
		addLabel: string;
		items: T[];
		saved: () => void;
		subtitle?: (item: T) => string;
		warn?: boolean;
		error?: string;
	} = $props();
	let item = $state<T>();
	let open = $state(false);
	let removing = $state(false);
	let failure = $state('');
	let moving = $state(false);
	const name = (part: T) => part.name ?? part.label ?? '';

	function edit(next?: T) {
		item = next;
		open = true;
	}
	async function remove() {
		if (!item) return;
		try {
			await call(api['event-parts']({ kind })({ id: item.id }).delete());
			saved();
		} catch (error) {
			failure = fieldError(
				error instanceof ApiError
					? (Object.values(error.fields ?? {})[0] ?? error.code)
					: 'error_unexpected'
			);
			throw error;
		}
	}
	async function move(index: number, by: number) {
		if (kind === 'sessions' || moving) return;
		const ids = items.map(({ id }) => id);
		[ids[index], ids[index + by]] = [ids[index + by], ids[index]];
		moving = true;
		try {
			await call(eventApi(eventId)({ kind }).reorder.put({ ids }));
			saved();
		} catch (error) {
			toast.error(fieldError(error instanceof ApiError ? error.code : 'error_unexpected'));
		} finally {
			moving = false;
		}
	}
</script>

<section class="border-border grid min-w-0 gap-2 border-t pt-4">
	<div class="flex flex-wrap items-center justify-between gap-2">
		<h2 class="font-semibold">{title}</h2>
		<Button variant="secondary" onclick={() => edit()}>{addLabel}</Button>
	</div>
	{#if error}<p role="alert" class="text-negative">{fieldError(error)}</p>{/if}
	{#if !items.length}<p class="text-muted">{m.setup_no_parts()}</p>{/if}
	<ul class="divide-rule m-0 list-none divide-y p-0">
		{#each items as row, index (row.id)}
			<li class="grid gap-1 py-2 sm:flex sm:min-h-12 sm:items-center sm:justify-between sm:py-1">
				<div class="min-w-0 wrap-anywhere">
					<div class="font-medium">{name(row)}</div>
					{#if subtitle}<small class="text-muted tabular-nums">{subtitle(row)}</small>{/if}
				</div>
				<div class="-ml-2 flex shrink-0 items-center sm:ml-0">
					{#if kind !== 'sessions'}
						<Button
							variant="tertiary"
							size="icon"
							aria-label={m.setup_move_up({ name: name(row) })}
							disabled={index === 0 || moving}
							onclick={() => move(index, -1)}><ArrowUp /></Button
						>
						<Button
							variant="tertiary"
							size="icon"
							aria-label={m.setup_move_down({ name: name(row) })}
							disabled={index === items.length - 1 || moving}
							onclick={() => move(index, 1)}><ArrowDown /></Button
						>
					{/if}
					<Button
						variant="tertiary"
						aria-label={m.setup_edit_part({ name: name(row) })}
						onclick={() => edit(row)}>{m.edit()}</Button
					>
					<Button
						variant="tertiary"
						aria-label={m.setup_remove_part({ name: name(row) })}
						onclick={() => {
							item = row;
							failure = '';
							removing = true;
						}}>{m.remove()}</Button
					>
				</div>
			</li>
		{/each}
	</ul>
</section>

<StaffSheet bind:open title={item ? m.setup_edit_part({ name: name(item) }) : addLabel}>
	{#if open}
		<PartForm
			{eventId}
			{currency}
			{timezone}
			{kind}
			{item}
			warn={warn && !!item}
			sort={item?.sort ?? Math.max(-1, ...items.map((part) => part.sort ?? 0)) + 1}
			saved={() => {
				open = false;
				saved();
			}}
		/>
	{/if}
</StaffSheet>
<ConfirmAction
	bind:open={removing}
	title={m.setup_part_remove({ name: item ? name(item) : '' })}
	label={m.remove()}
	run={remove}
	errorText={failure}
/>
