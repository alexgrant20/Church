<script lang="ts">
	import { formatMoney, settingDefinitions, type BookingDetail } from '@grii/shared';
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { replaceState } from '$app/navigation';
	import BlockError from '$lib/components/BlockError.svelte';
	import SkeletonRows from '$lib/components/SkeletonRows.svelte';
	import { Button } from '$lib/components/ui/button';
	import { m } from '$lib/paraglide/messages.js';
	import { fieldError } from '$lib/utils/field-error';
	import { ApiError } from '$lib/api/api';
	import TextLink from '$lib/components/TextLink.svelte';
	import AttendeeList from './AttendeeList.svelte';
	import BookingSession from './BookingSession.svelte';
	import GuestConfirm from './GuestConfirm.svelte';
	import BookingAgain from './BookingAgain.svelte';
	import CancelBooking from './CancelBooking.svelte';
	import HoldCountdown from './HoldCountdown.svelte';
	import TicketView from './TicketView.svelte';
	import WaitlistView from './WaitlistView.svelte';
	import { readBookingToken, takeCheckout } from './booking';
	import { cancelBooking, getBooking, startPayment } from './booking-api';

	let { id, signedIn, returning }: { id: string; signedIn: boolean; returning: boolean } = $props();
	let booking = $state<BookingDetail>();
	let token = $state<string>();
	let tokenChecked = $state(false);
	let linkRequired = $state(false);
	let offered = $state(false);
	let holdMinutes = $state<number>(settingDefinitions['events.holdMinutes'].default);
	let readFailed = $state(false);
	let payError = $state('');
	let paying = $state(false);
	let unconfirmed = $state(false);
	let request: Promise<void> | undefined;
	let revision = 0;
	const canView = $derived(signedIn || !!token);
	const pending = $derived(booking?.status === 'pending');
	const canPay = $derived(pending && !!booking?.due);

	function refresh() {
		const started = revision;
		request ??= getBooking(id, token)
			.then((data) => {
				if (started !== revision) return;
				if (booking?.status === 'waitlisted' && data.status === 'pending') offered = true;
				booking = data;
				readFailed = false;
				linkRequired = false;
			})
			.catch((error) => {
				if (started !== revision) return;
				linkRequired = !!token && error instanceof ApiError && error.status === 404;
				if (linkRequired) booking = undefined;
				else readFailed = true;
			})
			.finally(() => {
				request = undefined;
			});
		return request;
	}

	async function pay() {
		if (paying) return;
		paying = true;
		payError = '';
		try {
			const { redirectUrl } = await startPayment(id, token);
			if (!redirectUrl) throw new Error('Missing checkout URL');
			location.assign(redirectUrl);
		} catch (error) {
			payError = fieldError(error instanceof ApiError ? error.code : 'error_unexpected');
			await refresh();
			paying = false;
		}
	}

	async function cancel() {
		const result = await cancelBooking(id, token);
		if (booking) {
			revision++;
			booking = { ...booking, ...result, canCancel: false };
		}
		await request;
		await refresh();
	}

	function showConfirmed(data: BookingDetail) {
		revision++;
		booking = data;
		readFailed = false;
	}

	function openBooking() {
		token = readBookingToken(id, (url) => {
			// The current URL already has the app base path and payment return query.
			// eslint-disable-next-line svelte/no-navigation-without-resolve
			replaceState(url, page.state);
		});
		tokenChecked = true;
		if (canView) void refresh();
	}

	onMount(() => {
		const checkout = takeCheckout(id);
		openBooking();
		if (checkout && canView) void pay();
	});

	$effect(() => {
		if (!returning || !canPay) return;
		unconfirmed = false;
		const deadline = Date.now() + 120_000;
		const timer = setInterval(async () => {
			await refresh();
			if (Date.now() >= deadline) {
				clearInterval(timer);
				unconfirmed = true;
			}
		}, 3000);
		return () => clearInterval(timer);
	});
</script>

<svelte:window onpageshow={openBooking} onhashchange={openBooking} />

{#if tokenChecked && (!canView || linkRequired)}
	<p>{m.booking_email_link()}</p>
{:else if !booking}
	{#if readFailed}<BlockError text={m.load_booking_error()} onretry={refresh} />
	{:else}<SkeletonRows rows={3} columns={['minmax(0, 1fr)']} />{/if}
{:else}
	<div class="grid min-w-0 gap-4">
		<h1 class="text-2xl font-semibold">{booking.eventTitle}</h1>
		{#if booking.status !== 'confirmed'}
			<div class="grid gap-1">
				<BookingSession {booking} />
				<AttendeeList attendees={booking.attendees} />
			</div>
		{/if}
		{#if pending && token && booking.due === 0}
			<GuestConfirm {booking} {token} {refresh} onConfirmed={showConfirmed} />
		{:else if pending}
			<p class="font-semibold" role="status">{m.booking_waiting_payment()}</p>
			{#if offered && canPay}<p role="status" class="bg-raised rounded-lg p-3">
					{m.booking_waitlist_offer({ minutes: holdMinutes })}
				</p>{/if}
			{#if booking.holdUntil}<HoldCountdown
					holdUntil={booking.holdUntil}
					serverNow={booking.serverNow}
					onElapsed={refresh}
				/>{/if}
			{#if unconfirmed}<p role="status">{m.booking_payment_unconfirmed()}</p>{/if}
			{#if canPay}
				<p class="tabular-nums">
					{m.booking_amount_due({ total: formatMoney(booking.due, booking.currency) })}
				</p>
				<Button class="min-h-14! w-full!" loading={paying} onclick={pay}>{m.booking_pay()}</Button>
			{/if}
			{#if payError}<BlockError text={payError} />{/if}
		{:else if booking.status === 'confirmed'}
			<TicketView {booking} />
		{:else if booking.status === 'waitlisted'}
			<WaitlistView {id} {token} {refresh} onHoldMinutes={(minutes) => (holdMinutes = minutes)} />
		{:else}
			<p role="status">
				{booking.status === 'expired'
					? token && booking.total === 0
						? m.booking_guest_expired()
						: m.booking_expired()
					: m.booking_cancelled()}
			</p>
			{#if token && booking.status === 'expired'}
				<TextLink
					href={'/events/' + booking.eventId}
					class="inline-flex min-h-12 w-fit items-center">{m.booking_view_event()}</TextLink
				>
			{/if}
			{#if booking.replay}<BookingAgain {booking} />{/if}
		{/if}
		{#if booking.refundDue}<p role="status">
				{m.booking_refund_due({ amount: formatMoney(booking.refundable, booking.currency) })}
			</p>{/if}
		{#if readFailed}<BlockError text={m.booking_changes_pending()} onretry={refresh} />{/if}
		{#if booking.canCancel}<CancelBooking {booking} run={cancel} />{/if}
	</div>
{/if}
