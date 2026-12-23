<script lang="ts">
	import { formatMoney } from '@grii/shared';
	import { api, call } from '$lib/api/api';
	import BlockError from '$lib/components/BlockError.svelte';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import SkeletonRows from '$lib/components/SkeletonRows.svelte';
	import TextLink from '$lib/components/TextLink.svelte';
	import { getLocale } from '$lib/paraglide/runtime.js';
	import { m } from '$lib/paraglide/messages.js';
	import { counterMethods } from '$lib/features/booking/payment-methods';

	let revision = $state(0);
	const takings = $derived.by(() => {
		void revision;
		return call(api.me.takings.get());
	});
	const methods = Object.keys(counterMethods) as (keyof typeof counterMethods)[];
	const numbers = $derived(new Intl.NumberFormat(getLocale()));
</script>

<section class="grid gap-4">
	<TextLink href="/door" class="inline-flex min-h-12 w-fit items-center">{m.door()}</TextLink>
	<h1 class="text-2xl font-semibold">{m.counter_takings()}</h1>
	{#await takings}<SkeletonRows rows={3} columns={['1fr', '1fr']} />
	{:then rows}
		{#each rows as row (row.branchId + row.currency)}
			<section class="border-border grid gap-2 rounded-lg border p-3">
				<h2 class="font-semibold">{row.branchName} · {row.currency}</h2>
				<p class="text-muted">
					{row.count === 1
						? m.counter_count_one()
						: m.counter_count_many({ count: numbers.format(row.count) })}
				</p>
				<dl class="divide-rule divide-y">
					{#each methods as method (method)}
						<div class="flex flex-wrap justify-between gap-2 py-2">
							<dt>{counterMethods[method]()}</dt>
							<dd class="tabular-nums">{formatMoney(row[method], row.currency)}</dd>
						</div>
					{/each}
				</dl>
			</section>
		{:else}<EmptyState text={m.counter_takings_empty()} />{/each}
	{:catch}<BlockError text={m.check_in_load_error()} onretry={() => revision++} />{/await}
</section>
