<script lang="ts">
	import type { WaitlistView } from '@grii/shared';
	import { onMount } from 'svelte';
	import { ApiError } from '$lib/api/api';
	import BlockError from '$lib/components/BlockError.svelte';
	import SkeletonRows from '$lib/components/SkeletonRows.svelte';
	import { serviceClock } from '$lib/components/service-format';
	import { m } from '$lib/paraglide/messages.js';
	import { getLocale } from '$lib/paraglide/runtime.js';
	import { getWaitlist } from './booking-api';

	let {
		id,
		token,
		refresh,
		onHoldMinutes
	}: {
		id: string;
		token?: string;
		refresh: () => Promise<void>;
		onHoldMinutes: (value: number) => void;
	} = $props();
	let waiting = $state<WaitlistView>();
	let failure = $state(false);
	let busy = false;
	const number = $derived(new Intl.NumberFormat(getLocale()));

	async function load() {
		if (busy) return;
		busy = true;
		try {
			waiting = await getWaitlist(id, token);
			onHoldMinutes(waiting.holdMinutes);
			failure = false;
		} catch (error) {
			if (error instanceof ApiError && error.status === 409) await refresh();
			else failure = true;
		} finally {
			busy = false;
		}
	}

	onMount(() => {
		void load();
		const timer = setInterval(load, 30_000);
		return () => clearInterval(timer);
	});
</script>

<section aria-label={m.booking_waitlisted()} class="grid gap-2">
	{#if waiting}
		<p role="status" class="font-semibold">
			{m.booking_waitlist_position({
				position: number.format(waiting.position),
				places: number.format(waiting.placesAhead)
			})}
		</p>
		<p>
			{waiting.estimate
				? m.booking_waitlist_estimate({
						time: serviceClock(waiting.estimate, waiting.timezone)
					})
				: m.booking_waitlist_no_estimate()}
		</p>
	{:else if !failure}
		<SkeletonRows rows={2} columns={['minmax(0, 1fr)']} />
	{/if}
	{#if failure}<BlockError text={m.booking_waitlist_load_error()} onretry={load} />{/if}
</section>
