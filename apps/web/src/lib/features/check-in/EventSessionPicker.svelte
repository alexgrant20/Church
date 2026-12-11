<script lang="ts">
	import { resolve } from '$app/paths';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import InfiniteList from '$lib/components/InfiniteList.svelte';
	import TextLink from '$lib/components/TextLink.svelte';
	import { serviceDay, serviceHours } from '$lib/components/service-format';
	import { buttonVariants } from '$lib/components/ui/button';
	import { m } from '$lib/paraglide/messages.js';
	import { listDoorSessions } from './event-door-api';
</script>

<section class="grid gap-2" aria-label={m.event_sessions()}>
	<h2 class="text-xl font-semibold">{m.event_sessions()}</h2>
	<InfiniteList
		load={listDoorSessions}
		key={(item) => item.id}
		resetKey={null}
		errorText={m.check_in_load_error()}
	>
		{#snippet list(rows)}<ul class="divide-rule m-0 list-none divide-y p-0">
				{@render rows()}
			</ul>{/snippet}
		{#snippet row(item)}
			<li class="grid min-w-0 gap-2 py-2">
				<div class="wrap-anywhere">
					<p class="font-semibold">{item.eventTitle}</p>
					<p>{item.sessionName} · {item.branchName}</p>
					<p class="text-muted tabular-nums">
						{m.event_date_time({
							day: serviceDay(item.startsAt, item.timezone),
							time: serviceHours(item.startsAt, item.endsAt, item.timezone)
						})}
					</p>
				</div>
				<div class="flex flex-wrap gap-2">
					<a
						class={['no-underline', buttonVariants({ variant: 'secondary' })]}
						href={resolve('/(door)/door/sessions/[sessionId]', { sessionId: item.id })}
						>{m.check_in()}</a
					>
					<TextLink
						class={['no-underline', buttonVariants({ variant: 'tertiary' })]}
						href={'/door/counter/' +
							item.eventId +
							'?' +
							new URLSearchParams({ sessionId: item.id })}>{m.counter_open()}</TextLink
					>
				</div>
			</li>
		{/snippet}
		{#snippet empty()}<EmptyState text={m.event_door_no_sessions()} />{/snippet}
	</InfiniteList>
</section>
