<script lang="ts">
	import { onMount } from 'svelte';
	import { api, call } from '$lib/api/api';
	import BlockError from '$lib/components/BlockError.svelte';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import { m } from '$lib/paraglide/messages.js';
	import { getLocale } from '$lib/paraglide/runtime.js';
	import WalkIns from './WalkIns.svelte';

	let { service, revision }: { service: { id: string; walkIns: number }; revision: number } =
		$props();
	let counts = $state<{ now: number; lastWeek: number | null }>();
	let walkIns = $derived(service.walkIns);
	let failed = $state(false);
	let sequence = 0;
	const number = $derived(new Intl.NumberFormat(getLocale()));
	async function refresh() {
		const started = ++sequence;
		try {
			const [snapshot, services] = await Promise.all([
				call(api.door.services({ id: service.id }).counts.get()),
				call(api.door.services.get())
			]);
			if (started !== sequence) return;
			counts = snapshot;
			walkIns = services.find(({ id }) => id === service.id)?.walkIns ?? walkIns;
			failed = false;
		} catch {
			if (started === sequence) failed = true;
		}
	}
	$effect(() => {
		void revision;
		void refresh();
	});
	onMount(() => {
		const timer = window.setInterval(refresh, 15_000);
		return () => window.clearInterval(timer);
	});
</script>

<div class="border-border grid gap-3 rounded-xl border p-3">
	{#if counts}
		<p class="text-[1.75rem] tabular-nums">
			{m.door_checked_in({ count: number.format(counts.now) })}
		</p>
		{#if counts.lastWeek !== null}<p class="text-muted tabular-nums">
				{m.door_last_week({ count: number.format(counts.lastWeek) })}
			</p>{/if}
	{:else if !failed}<Skeleton class="h-8 w-36" />{/if}
	{#if failed}<BlockError text={m.check_in_load_error()} onretry={refresh} />{/if}
	<WalkIns
		serviceId={service.id}
		count={walkIns}
		ondone={(value) => {
			walkIns = value;
			void refresh();
		}}
	/>
</div>
