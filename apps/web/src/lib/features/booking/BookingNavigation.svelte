<script lang="ts" module>
	import { m } from '$lib/paraglide/messages.js';

	export function stepHeading(step: number, count: number) {
		if (step === 1) return m.booking_who();
		if (step === 2) return m.booking_tickets_add_ons();
		return step === count ? m.booking_review() : m.booking_questions();
	}
</script>

<script lang="ts">
	import { Button } from '$lib/components/ui/button';

	let { label, busy, back }: { label: string; busy: boolean; back?: () => void } = $props();
</script>

<Button type="submit" class="min-h-14! w-full!" loading={busy}>{label}</Button>
{#if back}<Button variant="secondary" class="w-full" disabled={busy} onclick={back}
		>{m.booking_back()}</Button
	>{/if}
