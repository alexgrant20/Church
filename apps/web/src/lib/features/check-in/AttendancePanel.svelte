<script lang="ts">
	import { untrack } from 'svelte';
	import { api, ApiError, call } from '$lib/api/api';
	import { session } from '$lib/api/session.svelte';
	import { canManageBranch } from '$lib/api/staff-access';
	import BlockError from '$lib/components/BlockError.svelte';
	import PageTitle from '$lib/components/PageTitle.svelte';
	import SkeletonRows from '$lib/components/SkeletonRows.svelte';
	import { serviceDay } from '$lib/components/service-format';
	import { m } from '$lib/paraglide/messages.js';
	import { toast } from '$lib/components/ui/sonner';
	import { getLocale } from '$lib/paraglide/runtime.js';
	import AttendanceEdits from './AttendanceEdits.svelte';
	import AttendanceNames from './AttendanceNames.svelte';

	let { serviceId }: { serviceId: string } = $props();
	const fetchReport = (id: string) => call(api.services({ id }).attendance.get());
	let report = $state<Awaited<ReturnType<typeof fetchReport>>>();
	let failure = $state<unknown>();
	let revision = $state(0);
	let sequence = 0;
	const number = $derived(new Intl.NumberFormat(getLocale()));

	// After the first load the page keeps showing the last report while it refreshes.
	async function load(id: string) {
		const mine = ++sequence;
		try {
			const next = await fetchReport(id);
			if (mine === sequence) [report, failure] = [next, undefined];
		} catch (error) {
			if (mine !== sequence) return;
			if (report) toast.error(m.check_in_load_error());
			else failure = error;
		}
	}
	$effect(() => {
		const id = serviceId;
		untrack(() => {
			[report, failure] = [undefined, undefined];
			void load(id);
		});
	});
	function refresh() {
		revision++;
		void load(serviceId);
	}
	function retry() {
		failure = undefined;
		void load(serviceId);
	}
</script>

<div class="grid gap-5">
	{#if report}
		{@const { service, total, expected, expectedWalkIns, walkIns, byHomeBranch } = report}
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
				<ul class="m-0 flex list-none flex-wrap gap-x-4 gap-y-2 p-0 tabular-nums">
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
	{:else if failure}
		<PageTitle title={m.attendance()} />
		{#if failure instanceof ApiError && failure.status === 404}<BlockError
				text={m.page_not_found_message()}
			/>
		{:else}<BlockError text={m.check_in_load_error()} onretry={retry} />{/if}
	{:else}
		<PageTitle title={m.attendance()} />
		<SkeletonRows rows={3} columns={['minmax(0, 1fr)']} />
	{/if}
</div>
