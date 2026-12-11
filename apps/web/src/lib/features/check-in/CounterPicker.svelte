<script lang="ts">
	import { resolve } from '$app/paths';
	import { api, call } from '$lib/api/api';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import InfiniteList from '$lib/components/InfiniteList.svelte';
	import { buttonVariants } from '$lib/components/ui/button';
	import { m } from '$lib/paraglide/messages.js';

	function load(cursor: string | null) {
		return call(api.door['counter-events'].get({ query: { cursor: cursor ?? undefined } }));
	}
</script>

<section class="grid gap-2" aria-label={m.counter_title()}>
	<h2 class="text-xl font-semibold">{m.counter_title()}</h2>
	<InfiniteList {load} key={(item) => item.id} resetKey={null} errorText={m.load_event_error()}>
		{#snippet list(rows)}<ul class="divide-rule m-0 list-none divide-y p-0">
				{@render rows()}
			</ul>{/snippet}
		{#snippet row(item)}
			<li class="flex items-center justify-between gap-4 py-2">
				<div class="min-w-0 wrap-anywhere">
					<p class="font-medium">{item.title}</p>
					<p class="text-muted">{item.branchName}</p>
				</div>
				<a
					class={['no-underline', buttonVariants({ variant: 'secondary' })]}
					href={resolve('/(door)/door/counter/[eventId]', { eventId: item.id })}
					>{m.counter_open()}</a
				>
			</li>
		{/snippet}
		{#snippet empty()}<EmptyState text={m.counter_no_events()} />{/snippet}
	</InfiniteList>
</section>
