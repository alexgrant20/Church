<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import { bookingInput, formatMoney, priceBooking, type EventDetail } from '@grii/shared';
	import { ApiError } from '$lib/api/api';
	import BlockError from '$lib/components/BlockError.svelte';
	import { Button } from '$lib/components/ui/button';
	import { m } from '$lib/paraglide/messages.js';
	import { fieldError } from '$lib/utils/field-error';
	import { focusFirstInvalid, issueFields, type FieldErrors } from '$lib/utils/form';
	import {
		blankDraft,
		bookingBody,
		errorStep,
		fittingTickets,
		stepCount,
		takeDraft,
		type Draft,
		type Mode
	} from './booking';
	import { createBooking } from './booking-api';
	import { setBookingFields } from './booking-fields';
	import { validateQuestions, validateTickets, validateWho } from './booking-validation';
	import QuestionsStep from './QuestionsStep.svelte';
	import ReviewStep from './ReviewStep.svelte';
	import TicketsStep from './TicketsStep.svelte';
	import WhoStep from './WhoStep.svelte';

	type Created = Awaited<ReturnType<typeof createBooking>>;
	let {
		event,
		mode,
		onCreated
	}: {
		event: EventDetail;
		mode: Mode;
		onCreated: (created: Created, draft: Draft, quotedTotal: number) => Promise<void>;
	} = $props();

	let draft = $state(untrack(() => takeDraft(event.id) ?? blankDraft(event)));
	const count = $derived(stepCount(event));
	let step = $state(1);
	let errors = $state<FieldErrors>({});
	let submitFailure = $state('');
	const shown = setBookingFields(new SvelteSet());
	const failure = $derived(
		submitFailure ||
			[
				...new Set(
					Object.entries(errors)
						.filter(([path]) => !shown.has(path))
						.map(([, key]) => fieldError(key))
				)
			].join(' ')
	);
	let busy = $state(false);
	let form: HTMLFormElement;
	let heading: HTMLElement;
	const quote = $derived(
		step === count ? priceBooking(event, bookingBody(draft, mode), new Date()) : null
	);
	const headingText = $derived(
		step === 1
			? m.booking_who()
			: step === 2
				? m.booking_tickets_add_ons()
				: step === count
					? m.booking_review()
					: m.booking_questions()
	);

	function move(next: number) {
		step = next;
		void tick().then(() => heading.focus());
	}

	function adjustTicketSelections() {
		for (const person of draft.people) {
			const options = fittingTickets(event, draft, person).filter(
				({ price }) => event.onlinePayment || price === 0
			);
			person.addOns = person.addOns.filter(({ addOnId }) =>
				event.addOns.some(({ id }) => id === addOnId)
			);
			if (!options.some(({ id }) => id === person.ticketTypeId))
				person.ticketTypeId = options.length === 1 ? options[0].id : '';
		}
	}

	function advance() {
		errors =
			step === 1
				? validateWho(event, draft, mode)
				: step === 2
					? validateTickets(event, draft)
					: validateQuestions(event, draft);
		if (Object.keys(errors).length) return showIssues(errors);
		if (step === 1) adjustTicketSelections();
		move(step + 1);
	}

	function showIssues(fields: FieldErrors, code = 'error_invalid') {
		errors = fields;
		const paths = Object.keys(fields);
		if (!paths.length) {
			submitFailure = fieldError(code);
			return;
		}
		const firstStep = Math.min(...paths.map((path) => errorStep(path, count)));
		if (step !== firstStep) move(firstStep);
		void focusFirstInvalid(form);
	}

	async function submit(eventSubmit: SubmitEvent) {
		eventSubmit.preventDefault();
		if (busy) return;
		submitFailure = '';
		if (step < count) return advance();
		const input = bookingInput.safeParse(bookingBody(draft, mode));
		if (!input.success) return showIssues(issueFields(input.error));
		busy = true;
		try {
			const created = await createBooking(event.id, input.data);
			await onCreated(created, $state.snapshot(draft), quote!.total);
		} catch (error) {
			if (error instanceof ApiError && error.fields) showIssues(error.fields, error.code);
			else submitFailure = fieldError(error instanceof ApiError ? error.code : 'error_unexpected');
		} finally {
			busy = false;
		}
	}
</script>

<form class="grid gap-4" bind:this={form} onsubmit={submit}>
	<p aria-live="polite" class="text-muted">{m.booking_step({ step, count })}</p>
	<h2 class="text-xl font-semibold" tabindex="-1" bind:this={heading}>{headingText}</h2>
	{#if step === 1}
		<WhoStep {event} bind:draft {mode} {errors} />
	{:else if step === 2}
		<TicketsStep {event} bind:draft {errors} />
	{:else if quote}
		<ReviewStep {event} {draft} {quote} />
	{:else}
		<QuestionsStep {event} bind:draft {errors} />
	{/if}
	{#if failure}<BlockError text={failure} />{/if}
	<Button type="submit" class="min-h-14! w-full!" loading={busy}>
		{step < count
			? m.booking_next()
			: quote?.total
				? m.booking_pay_total({ total: formatMoney(quote.total, event.currency) })
				: m.event_book()}
	</Button>
	{#if step > 1}
		<Button
			variant="tertiary"
			disabled={busy}
			onclick={() => {
				submitFailure = '';
				errors = {};
				move(step - 1);
			}}>{m.booking_back()}</Button
		>
	{/if}
</form>
