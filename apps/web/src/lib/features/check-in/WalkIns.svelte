<script lang="ts">
	import { api, call } from '$lib/api/api';
	import { Button } from '$lib/components/ui/button';
	import { m } from '$lib/paraglide/messages.js';
	import { getLocale } from '$lib/paraglide/runtime.js';

	let {
		serviceId,
		count,
		ondone
	}: { serviceId: string; count: number; ondone: (count: number) => void } = $props();
	let busy = $state(false);
	let failed = $state(false);
	async function change(delta: -1 | 1) {
		if (busy || (delta < 0 && count === 0)) return;
		busy = true;
		failed = false;
		try {
			ondone(
				(await call(api.door.services({ id: serviceId })['walk-ins'].post({ delta }))).walkIns
			);
		} catch {
			failed = true;
		} finally {
			busy = false;
		}
	}
</script>

<section aria-label={m.walk_ins()} class="flex flex-wrap items-center justify-between gap-2">
	<h2 class="font-medium">{m.walk_ins()}</h2>
	<div class="flex items-center gap-3 tabular-nums">
		<Button
			variant="secondary"
			class="min-w-12"
			aria-label={m.remove_walk_in()}
			aria-disabled={busy || !count}
			onclick={() => change(-1)}>{m.minus_sign()}</Button
		>
		<output>{new Intl.NumberFormat(getLocale()).format(count)}</output>
		<Button
			variant="secondary"
			class="min-w-12"
			aria-label={m.add_walk_in()}
			aria-disabled={busy}
			onclick={() => change(1)}>{m.plus_sign()}</Button
		>
	</div>
	{#if failed}<p role="alert" class="text-negative basis-full">{m.check_in_save_error()}</p>{/if}
</section>
