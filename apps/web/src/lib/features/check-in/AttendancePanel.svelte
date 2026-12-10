<script lang="ts">
	import { api, ApiError, call } from '$lib/api/api';
	import { session } from '$lib/api/session.svelte';
	import { canManageBranch } from '$lib/api/staff-access';
	import BlockError from '$lib/components/BlockError.svelte';
	import PageTitle from '$lib/components/PageTitle.svelte';
	import SkeletonRows from '$lib/components/SkeletonRows.svelte';
	import { serviceDay } from '$lib/components/service-format';
	import { m } from '$lib/paraglide/messages.js';
	import { getLocale } from '$lib/paraglide/runtime.js';
	import AttendanceEdits from './AttendanceEdits.svelte';
	import AttendanceNames from './AttendanceNames.svelte';

	let { serviceId }: { serviceId: string } = $props();
	let revision = $state(0);
	const report = $derived.by(() => {
		void revision;
		return call(api.services({ id: serviceId }).attendance.get());
	});
	const number = new Intl.NumberFormat(getLocale());
	const refresh = () => revision++;
</script>

<div class="grid gap-5">
	{#await report}
		<PageTitle title={m.attendance()} />
		<SkeletonRows rows={3} columns={['minmax(0, 1fr)']} />
	{:then { service, total, expected, expectedWalkIns, walkIns, byHomeBranch }}
		{@const writable = canManageBranch(session.actor?.roles ?? [], service.branchId)}
		<PageTitle
			title={m.attendance_title({ service: service.name })}
			subtitle={m.sermon_service_context({
				branch: service.branchName,
				date: serviceDay(service.startsAt, service.timezone, true)
			})}
		/>
		<section class="border-border grid gap-3 rounded-xl border p-4">
			<div class="flex flex-wrap items-baseline gap-x-6 gap-y-2 tabular-nums">
				<p class="text-[1.75rem]">{m.attendance_came({ count: number.format(total) })}</p>
				{#if expected !== null}<p>
						{m.attendance_expected({ count: number.format(expected) })}
					</p>{/if}
				<p class="text-muted">{m.attendance_walk_ins({ count: number.format(walkIns) })}</p>
			</div>
			{#if byHomeBranch.length}
				<h2 class="font-semibold">{m.attendance_by_branch()}</h2>
				<ul class="flex flex-wrap gap-x-4 gap-y-2 tabular-nums">
					{#each byHomeBranch as branch (branch.branchId)}
						<li>
							{m.attendance_branch_count({
								branch: branch.branchName,
								count: number.format(branch.count)
							})}
						</li>
					{/each}
				</ul>
			{/if}
		</section>
		{#if writable}<AttendanceEdits
				{serviceId}
				expected={expected === null ? null : expectedWalkIns}
				ondone={refresh}
			/>{/if}
		<AttendanceNames
			{serviceId}
			timezone={service.timezone}
			{writable}
			{revision}
			ondone={refresh}
		/>
	{:catch error}
		<PageTitle title={m.attendance()} />
		{#if error instanceof ApiError && error.status === 404}<BlockError
				text={m.page_not_found_message()}
			/>
		{:else}<BlockError text={m.check_in_load_error()} onretry={refresh} />{/if}
	{/await}
</div>
