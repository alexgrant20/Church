<script lang="ts">
	import { m } from '$lib/paraglide/messages.js';
	import { getLocale } from '$lib/paraglide/runtime.js';
	let {
		holdUntil,
		serverNow,
		onElapsed,
		confirming = false
	}: {
		holdUntil: string;
		serverNow: string;
		onElapsed: () => void;
		confirming?: boolean;
	} = $props();
	let remaining = $state(0);
	let lastRefresh = -Infinity;

	$effect(() => {
		const offset = Date.parse(serverNow) - Date.now();
		const expiry = Date.parse(holdUntil);
		function update(poll: boolean) {
			const now = Date.now();
			const seconds = Math.max(0, Math.ceil((expiry - (now + offset)) / 1000));
			remaining = seconds;
			// Hold expiry is processed by a job, so the first read at zero can still be pending.
			if (poll && seconds === 0 && now - lastRefresh >= 3000) {
				lastRefresh = now;
				onElapsed();
			}
		}
		update(false);
		const timer = setInterval(() => update(true), 1000);
		return () => clearInterval(timer);
	});

	const digits = $derived(
		new Intl.NumberFormat(getLocale(), {
			minimumIntegerDigits: 2,
			useGrouping: false
		})
	);
	const time = $derived(
		digits.format(Math.floor(remaining / 60)) + ':' + digits.format(remaining % 60)
	);
</script>

<p role="timer" class="tabular-nums">
	{confirming ? m.booking_confirmation_hold({ time }) : m.booking_hold_time({ time })}
</p>
