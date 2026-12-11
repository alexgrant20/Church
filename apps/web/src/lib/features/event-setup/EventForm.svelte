<script lang="ts">
	import { untrack } from 'svelte';
	import { eventInput } from '@grii/shared';
	import { api, ApiError, call } from '$lib/api/api';
	import { m } from '$lib/paraglide/messages.js';
	import { focusFirstInvalid, issueFields, type FieldErrors } from '$lib/utils/form';
	import { fieldError } from '$lib/utils/field-error';
	import BlockError from '$lib/components/BlockError.svelte';
	import { Button } from '$lib/components/ui/button';
	import { toast } from '$lib/components/ui/sonner';
	import { eventApi, type StaffEvent } from './setup-api';
	import { eventDraft, instant, numberOrNull } from './event-fields';
	import DetailsSection from './DetailsSection.svelte';
	import LimitsSection from './LimitsSection.svelte';
	import BookingWindowSection from './BookingWindowSection.svelte';
	import BranchesSection from './BranchesSection.svelte';

	let {
		event,
		branchId,
		timezone,
		errors = $bindable({}),
		saved
	}: {
		event?: StaffEvent;
		branchId: string;
		timezone: string;
		errors?: FieldErrors;
		saved: (id: string) => void | Promise<void>;
	} = $props();
	let value = $state(untrack(() => eventDraft(event, branchId, timezone)));
	let form: HTMLFormElement;
	let busy = $state(false);
	let failure = $state('');

	async function save(e: SubmitEvent) {
		e.preventDefault();
		if (busy) return;
		errors = {};
		failure = '';
		const parsed = eventInput.safeParse({
			...value,
			quota: numberOrNull(value.quota),
			maxPeoplePerBooking: Number(value.maxPeoplePerBooking),
			bookingOpensAt: instant(value.bookingOpensAt, timezone),
			bookingClosesAt: instant(value.bookingClosesAt, timezone)
		});
		if (!parsed.success) {
			errors = issueFields(parsed.error);
			return focusFirstInvalid(form);
		}
		busy = true;
		try {
			const { branchId, ...body } = parsed.data;
			const result = event
				? await call(eventApi(event.id).patch(body))
				: await call(api.events.post({ branchId, ...body }));
			toast.success(m.setup_saved());
			await saved(result.id);
		} catch (error) {
			if (error instanceof ApiError && error.fields) errors = error.fields;
			else failure = error instanceof ApiError ? fieldError(error.code) : m.error_unexpected();
		} finally {
			busy = false;
			if (Object.keys(errors).length) await focusFirstInvalid(form);
		}
	}
</script>

<form bind:this={form} onsubmit={save} novalidate class="grid gap-4">
	<fieldset disabled={busy} class="grid min-w-0 gap-5">
		<DetailsSection bind:value {errors} />
		<BookingWindowSection bind:value {errors} />
		<LimitsSection bind:value {errors} />
		<BranchesSection {branchId} bind:value={value.alsoBranchIds} error={errors.alsoBranchIds} />
	</fieldset>
	{#if failure}<BlockError text={failure} onretry={() => form.requestSubmit()} />{/if}
	<div>
		<Button type="submit" loading={busy} variant={event ? 'secondary' : 'primary'}
			>{m.save()}</Button
		>
	</div>
</form>
