<script lang="ts">
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import { toast } from 'svelte-sonner';
	import { m } from '$lib/paraglide/messages.js';
	import { getLocale } from '$lib/paraglide/runtime.js';
	import Field from '$lib/components/Field.svelte';
	import PageTitle from '$lib/components/PageTitle.svelte';
	import { serviceHours } from '$lib/components/service-format';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import * as Sheet from '$lib/components/ui/sheet';
	import PlanningGrid from '$lib/features/schedule/PlanningGrid.svelte';
	import PreviewStaff from './PreviewStaff.svelte';
	import { gridColumns, gridRows, pastor, period, services, timeZone } from './sample';

	let offset = $state(0);
	let rows = $state(gridRows());
	let active = $state<{ row: number; col: number }>();
	let speaker = $state('');
	let leader = $state('');
	let sheetOpen = $state(false);
	const drafts = $derived(
		rows.flatMap(({ cells }, row) =>
			cells.filter(
				(cell, col) =>
					cell?.status === 'draft' && cell.speaker && !isClash(row, col, cell.speaker.name)
			)
		)
	);
	const ready = $derived(drafts.length);
	const count = $derived(new Intl.NumberFormat(getLocale()).format(ready));
	const speakerId = $props.id();
	const clashMessage = m.speaker_clash({
		branch: m.sample_branch_central(),
		service: m.sample_service_morning(),
		time: serviceHours(services[0].startsAt, services[0].endsAt, timeZone)
	});
	function isClash(row: number, col: number, name?: string) {
		return offset === 0 && row === 1 && col === 0 && name === pastor.name;
	}
	const activeClash = $derived(active && isClash(active.row, active.col, speaker.trim()));

	function move(direction: -1 | 1) {
		offset += direction * 91;
		rows = gridRows(offset);
	}

	function edit(row: number, col: number) {
		const cell = rows[row].cells[col];
		if (!cell?.editable) return;
		active = { row, col };
		speaker = cell.speaker?.name ?? '';
		leader = cell.worshipLeader ?? '';
		sheetOpen = true;
	}

	function save() {
		if (!active || activeClash) return;
		const cell = rows[active.row].cells[active.col];
		if (!cell) return;
		const name = speaker.trim();
		cell.speaker = name === pastor.name ? pastor : name ? { name, visiting: true } : null;
		cell.worshipLeader = leader.trim() || null;
		if (!cell.speaker) cell.status = 'draft';
		sheetOpen = false;
		toast.success(m.sample_grid_updated());
	}

	function publish() {
		for (const cell of drafts) if (cell) cell.status = 'published';
		toast.success(m.sample_services_published());
	}
</script>

<PreviewStaff screen="planning-grid" title={m.planning_grid()}>
	<div class="grid min-w-0 gap-4">
		<PageTitle title={m.planning_grid()} />
		<div class="flex flex-wrap items-end gap-2">
			<div class="mr-2">
				<p class="text-muted text-xs">{m.planning_range()}</p>
				<p class="font-semibold tabular-nums">{period(91, offset)}</p>
			</div>
			<Button
				variant="secondary"
				size="icon"
				aria-label={m.sample_range_previous()}
				onclick={() => move(-1)}><ChevronLeft aria-hidden="true" /></Button
			>
			<Button
				variant="secondary"
				size="icon"
				aria-label={m.sample_range_next()}
				onclick={() => move(1)}><ChevronRight aria-hidden="true" /></Button
			>
		</div>
		<PlanningGrid columns={gridColumns} {rows} open={edit}>
			{#snippet clash(row, col)}
				{#if isClash(row, col, rows[row].cells[col]?.speaker?.name)}<p
						class="text-pill-negative-ink bg-pill-negative-bg mx-1 my-1 rounded-md px-2 py-1 text-xs wrap-anywhere"
					>
						{clashMessage}
					</p>{/if}
			{/snippet}
		</PlanningGrid>
		<footer
			data-no-print
			class="border-border bg-surface sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-2 border-t py-3"
		>
			<p class="font-medium tabular-nums">
				{ready === 1 ? m.single_draft_ready() : m.drafts_ready({ count })}
			</p>
			<Button disabled={!ready} onclick={publish}
				>{ready === 1 ? m.publish_single_service() : m.publish_services({ count })}</Button
			>
		</footer>
	</div>
	<Sheet.Root bind:open={sheetOpen}>
		{#if active}
			<Sheet.Content class="preview-service-sheet" data-no-print>
				<Sheet.Title class="pr-12 text-lg font-semibold">{gridColumns[active.col].name}</Sheet.Title
				>
				<Sheet.Description class="text-muted">{rows[active.row].date}</Sheet.Description>
				<form
					class="grid gap-4"
					onsubmit={(event) => {
						event.preventDefault();
						save();
					}}
				>
					<Field id={speakerId} label={m.speaker_label()}>
						{#snippet children(control)}
							<Input
								{...control}
								bind:value={speaker}
								aria-invalid={activeClash || undefined}
								aria-describedby={activeClash ? speakerId + '-clash' : undefined}
							/>
						{/snippet}
					</Field>
					{#if activeClash}<p id={speakerId + '-clash'} class="text-negative -mt-3">
							{clashMessage}
						</p>{/if}
					<Field id={speakerId + '-leader'} label={m.worship_leader_label()}>
						{#snippet children(control)}<Input {...control} bind:value={leader} />{/snippet}
					</Field>
					<Button type="submit" disabled={!!activeClash}>{m.save()}</Button>
				</form>
			</Sheet.Content>
		{/if}
	</Sheet.Root>
</PreviewStaff>
