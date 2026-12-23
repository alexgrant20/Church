<script lang="ts">
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import { api, call } from '$lib/api/api';
	import { toast } from '$lib/components/ui/sonner';
	import PublishBar from './PublishBar.svelte';
	import ServiceSheet from './ServiceSheet.svelte';
	import { m } from '$lib/paraglide/messages.js';
	import { getLocale } from '$lib/paraglide/runtime.js';
	import { dateLocale } from '$lib/utils/locale';
	import BlockError from '$lib/components/BlockError.svelte';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import SkeletonRows from '$lib/components/SkeletonRows.svelte';
	import { Button } from '$lib/components/ui/button';
	import type { Branch } from '../branches/branch';
	import PlanningGrid from './PlanningGrid.svelte';
	import { planningRange } from './schedule';
	import { loadGrid, type GridService } from './schedule-api';
	import { gridView } from './grid-view';

	let { branch }: { branch: Branch } = $props();
	let offset = $state(0),
		revision = $state(0);
	let selected = $state<GridService | null>(null),
		open = $state(false);
	let publishing = $state(false),
		publishFailed = $state(false);
	function edit(service: GridService | null) {
		selected = service;
		open = true;
	}

	async function publish(ids: string[]) {
		if (publishing || !ids.length) return;
		publishing = true;
		publishFailed = false;
		let published = 0,
			skipped = 0;
		try {
			for (let i = 0; i < ids.length; i += 500) {
				const result = await call(
					api.branches({ id: branch.id }).services.publish.post({ ids: ids.slice(i, i + 500) })
				);
				published += result.published;
				skipped += result.skipped;
			}
		} catch {
			publishFailed = true;
		} finally {
			publishing = false;
			if (published || skipped || !publishFailed) revision++;
			const number = new Intl.NumberFormat(getLocale());
			if (published) toast.success(m.services_published_count({ count: number.format(published) }));
			if (skipped) toast.success(m.services_skipped_count({ count: number.format(skipped) }));
		}
	}
	const range = $derived(planningRange(branch.timezone, offset));
	const loading = $derived.by(() => {
		void revision;
		return loadGrid(branch.id, range);
	});
	const period = $derived(
		new Intl.DateTimeFormat(dateLocale(), {
			dateStyle: 'medium',
			timeZone: 'UTC'
		}).formatRange(new Date(range.from), new Date(range.to))
	);
</script>

<div class="flex flex-wrap items-end gap-2">
	<div class="mr-2">
		<p class="text-muted text-xs">{m.planning_range()}</p>
		<p class="font-semibold tabular-nums">{period}</p>
	</div>
	<Button
		variant="secondary"
		size="icon"
		aria-label={m.planning_previous()}
		onclick={() => (offset -= 28)}><ChevronLeft aria-hidden="true" /></Button
	>
	<Button
		variant="secondary"
		size="icon"
		aria-label={m.planning_next()}
		onclick={() => (offset += 28)}><ChevronRight aria-hidden="true" /></Button
	>
	<Button variant="secondary" class="ml-auto" onclick={() => edit(null)}>{m.new_service()}</Button>
</div>

{#await loading}
	<div class="border-border rounded-lg border p-3">
		<SkeletonRows rows={4} columns={['6rem', '12rem']} />
	</div>
{:then result}
	{@const ids = result.items
		.filter((item) => item.editable && item.status === 'draft' && item.speaker)
		.map((item) => item.id)}
	{#if result.items.length}
		{@const view = gridView(result.items, range, branch.timezone)}
		<PlanningGrid
			columns={view.columns}
			rows={view.rows}
			open={(row, column) => {
				const item = view.at(row, column);
				if (item) edit(item);
			}}
		/>
	{:else}
		<div class="border-border rounded-lg border px-3">
			<EmptyState
				text={m.no_services_in_range()}
				action={{ href: '/services/templates', label: m.service_templates() }}
			/>
		</div>
	{/if}
	<PublishBar
		ready={ids.length}
		busy={publishing}
		failed={publishFailed}
		publish={() => publish(ids)}
	/>
{:catch}
	<div class="border-border rounded-lg border p-3">
		<BlockError text={m.services_load_error()} onretry={() => revision++} />
	</div>
{/await}

<ServiceSheet bind:open service={selected} {branch} saved={() => revision++} />
