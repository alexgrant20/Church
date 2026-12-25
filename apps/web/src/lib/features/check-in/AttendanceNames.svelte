<script lang="ts">
	import { api, call } from '$lib/api/api';
	import ConfirmAction from '$lib/components/ConfirmAction.svelte';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import InfiniteList from '$lib/components/InfiniteList.svelte';
	import { serviceDay } from '$lib/components/service-format';
	import { Button } from '$lib/components/ui/button';
	import { toast } from '$lib/components/ui/sonner';
	import { m } from '$lib/paraglide/messages.js';
	import { formatClock } from '$lib/utils/locale';

	let {
		serviceId,
		timezone,
		writable,
		revision,
		ondone
	}: {
		serviceId: string;
		timezone: string;
		writable: boolean;
		revision: number;
		ondone: () => void;
	} = $props();
	const endpoint = $derived(api.services({ id: serviceId }).attendance);
	let target = $state<{ personId: string; fullName: string }>();
	let confirm = $state(false);
	const methods = { home: m.nav_home, check_in_page: m.check_in, door: m.door, staff: m.staff };
	const load = (cursor: string | null) =>
		call(endpoint.people.get({ query: { cursor: cursor ?? undefined, limit: 50 } }));
	async function undo() {
		if (!target) return;
		await call(endpoint.delete({ personId: target.personId }));
		toast.success(m.saved());
		ondone();
	}
</script>

<section class="grid gap-2">
	<h2 class="text-base font-semibold">{m.attendance_names()}</h2>
	<InfiniteList
		{load}
		resetKey={revision}
		key={(person) => person.personId}
		errorText={m.check_in_load_error()}
	>
		{#snippet list(rows)}<ul class="divide-rule m-0 list-none divide-y p-0">
				{@render rows()}
			</ul>{/snippet}
		{#snippet row(person)}
			<li class="flex min-h-12 flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2">
				<div class="min-w-0 wrap-anywhere">
					<p class="font-medium">{person.fullName}</p>
					<p class="text-muted text-xs">
						{m.attendance_person_context({
							branch: person.homeBranchName,
							method: methods[person.method]()
						})}
					</p>
				</div>
				<time datetime={person.checkedInAt} class="text-muted text-xs tabular-nums"
					>{m.service_date_time({
						date: serviceDay(person.checkedInAt, timezone),
						time: formatClock(person.checkedInAt, timezone)
					})}</time
				>
				{#if writable}<Button
						variant="tertiary"
						onclick={() => {
							target = person;
							confirm = true;
						}}>{m.undo()}</Button
					>{/if}
			</li>
		{/snippet}
		{#snippet empty()}<EmptyState text={m.attendance_empty()} />{/snippet}
	</InfiniteList>
</section>
<ConfirmAction
	bind:open={confirm}
	title={m.door_undo_title({ name: target?.fullName ?? '' })}
	label={m.undo()}
	dismiss={m.keep_check_in()}
	run={undo}
/>
