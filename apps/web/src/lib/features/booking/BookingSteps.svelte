<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import {
		bookingInput,
		formatMoney,
		priceBooking,
		type BookingQuote,
		type EventDetail
	} from '@grii/shared';
	import { ApiError } from '$lib/api/api';
	import BlockError from '$lib/components/BlockError.svelte';
	import BookingNavigation, { stepHeading } from './BookingNavigation.svelte';
	import { m } from '$lib/paraglide/messages.js';
	import { fieldError } from '$lib/utils/field-error';
	import { focusFirstInvalid, issueFields, type FieldErrors } from '$lib/utils/form';
	import { moneyInput } from '$lib/utils/money';
	import {
		blankDraft,
		bookingBody,
		errorStep,
		joinsWaitlist,
		prepareTickets,
		stepCount,
		takeDraft,
		type Draft,
		type Mode
	} from './booking';
	import { createBooking } from './booking-api';
	import { createCounterBooking } from './counter-api';
	import { setBookingFields } from './booking-fields';
	import { validateQuestions, validateTickets, validateWho } from './booking-validation';
	import CounterPayment from './CounterPayment.svelte';
	import QuestionsStep from './QuestionsStep.svelte';
	import ReviewStep from './ReviewStep.svelte';
	import TicketsStep from './TicketsStep.svelte';
	import WhoStep from './WhoStep.svelte';

	type Created = Awaited<ReturnType<typeof createBooking>>;
	let {
		event,
		mode,
		onCreated,
		onCounterCreated,
		allowTransfer = false,
		sessionId
	}: {
		event: EventDetail;
		mode: Mode;
		allowTransfer?: boolean;
		sessionId?: string;
		onCreated?: (created: Created, draft: Draft, quotedTotal: number) => Promise<void>;
		onCounterCreated?: (ticketCode: string) => void;
	} = $props();

	function initialDraft() {
		if (mode !== 'counter') return takeDraft(event.id) ?? blankDraft(event);
		const draft = blankDraft(event);
		if (sessionId && event.sessions.some(({ id }) => id === sessionId)) draft.sessionId = sessionId;
		return draft;
	}

	let draft = $state(untrack(initialDraft));
	const counter = $derived(mode === 'counter');
	const count = $derived(stepCount(event));
	let step = $state(1);
	let found = $state<FieldErrors>({});
	let checkedHere = $state(false);
	// What this step's own check found goes away as soon as the field is right.
	const errors = $derived.by(() => {
		if (!checkedHere) return found;
		return Object.fromEntries(Object.entries(check()).filter(([path]) => path in found));
	});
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
	let reviewTime = $state(new Date());
	let amount = $state('');
	let method = $state('cash');
	let amountError = $state<string>();
	let serverQuote = $state<BookingQuote>();
	const quote = $derived(
		step === count ? (serverQuote ?? priceBooking(event, draft, reviewTime)) : null
	);

	function move(next: number) {
		if (next === count) {
			serverQuote = undefined;
			reviewTime = new Date();
			if (counter)
				amount = moneyInput(priceBooking(event, draft, reviewTime).total, event.currency);
		}
		step = next;
		void tick().then(() => heading.focus());
	}

	function check() {
		if (step === 1) return validateWho(event, draft, mode);
		return step === 2 ? validateTickets(event, draft) : validateQuestions(event, draft);
	}

	function advance() {
		found = check();
		checkedHere = true;
		if (Object.keys(found).length) return void focusFirstInvalid(form);
		if (step === 1) prepareTickets(event, draft, counter);
		move(step + 1);
	}

	function showIssues(fields: FieldErrors, code = 'error_invalid') {
		found = fields;
		checkedHere = false;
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
		amountError = undefined;
		if (step < count) return advance();
		if (!quote) return;
		busy = true;
		try {
			if (counter) {
				const result = await createCounterBooking(event, draft, quote.total, amount, method);
				if ('ticketCode' in result) return onCounterCreated?.(result.ticketCode);
				serverQuote = result.quote;
				amount = result.amount;
				submitFailure = m.booking_price_changed();
				return;
			}
			const input = bookingInput.safeParse(bookingBody(draft, mode));
			if (!input.success) return showIssues(issueFields(input.error));
			const created = await createBooking(event.id, input.data);
			await onCreated?.(created, $state.snapshot(draft), quote.total);
		} catch (error) {
			if (counter && error instanceof ApiError && error.fields?.amount) {
				amountError = 'error_counter_amount';
			} else if (error instanceof ApiError && error.fields) showIssues(error.fields, error.code);
			else submitFailure = fieldError(error instanceof ApiError ? error.code : 'error_unexpected');
		} finally {
			busy = false;
			if (amountError) await focusFirstInvalid(form);
		}
	}
</script>

<form class="grid gap-4" novalidate bind:this={form} onsubmit={submit}>
	<p aria-live="polite" class="text-muted">{m.booking_step({ step, count })}</p>
	<h2 class="text-xl font-semibold" tabindex="-1" bind:this={heading}>
		{stepHeading(step, count)}
	</h2>
	{#if step === 1}
		<WhoStep {event} bind:draft {mode} {errors} />
	{:else if step === 2}
		<TicketsStep {event} bind:draft {errors} {counter} />
	{:else if quote}
		<ReviewStep {event} {draft} {quote} />
		{#if counter && quote.total > 0}<CounterPayment
				bind:method
				bind:amount
				{allowTransfer}
				error={amountError}
				{busy}
			/>{/if}
	{:else}
		<QuestionsStep {event} bind:draft {errors} />
	{/if}
	{#if failure}<BlockError text={failure} />{/if}
	<BookingNavigation
		{busy}
		label={step < count
			? m.booking_next()
			: counter
				? m.counter_book()
				: joinsWaitlist(event, draft)
					? m.booking_join_waitlist()
					: quote?.total
						? m.booking_pay_total({ total: formatMoney(quote.total, event.currency) })
						: m.event_book()}
		back={step > 1
			? () => {
					submitFailure = '';
					amountError = undefined;
					found = {};
					move(step - 1);
				}
			: undefined}
	/>
</form>
