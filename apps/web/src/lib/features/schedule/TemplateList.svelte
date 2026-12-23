<script lang="ts">
	import { api, call } from '$lib/api/api';
	import { m } from '$lib/paraglide/messages.js';
	import ConfirmAction from '$lib/components/ConfirmAction.svelte';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import InfiniteList from '$lib/components/InfiniteList.svelte';
	import StaffSheet from '$lib/components/StaffSheet.svelte';
	import { serviceLanguage } from '$lib/components/service-format';
	import { Button } from '$lib/components/ui/button';
	import { toast } from '$lib/components/ui/sonner';
	import { loadTemplates, type ServiceTemplate } from './schedule-api';
	import TemplateForm from './TemplateForm.svelte';
	import { weekdayLabel } from './service-options';

	let { branchId, open = $bindable(false) }: { branchId: string; open?: boolean } = $props();
	let selected = $state<ServiceTemplate | null>(null);
	let removing = $state(false),
		revision = $state(0);

	// A sheet opened from the page title is always for a new template.
	function show(next: boolean) {
		open = next;
		if (!next) selected = null;
	}
	function saved() {
		show(false);
		revision++;
	}
	async function remove() {
		if (!selected) return;
		await call(api['service-templates']({ id: selected.id }).delete());
		toast.success(m.template_removed());
		saved();
	}
</script>

<section class="border-rule border-t" aria-label={m.service_templates()}>
	<InfiniteList
		load={(cursor) => loadTemplates(branchId, cursor)}
		resetKey={revision}
		key={(item) => item.id}
		errorText={m.templates_load_error()}
	>
		{#snippet row(item)}
			<Button
				variant="tertiary"
				class="border-rule min-h-12 w-full justify-start rounded-none border-x-0 border-t-0 border-b px-0 py-2 text-start [&>span]:grid [&>span]:w-full [&>span]:justify-stretch sm:[&>span]:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,2fr)] sm:[&>span]:gap-x-4"
				onclick={() => {
					selected = item;
					open = true;
				}}
			>
				<span class="font-semibold">{item.name}</span>
				<span class="text-muted text-xs tabular-nums"
					>{m.service_date_time({
						date: weekdayLabel(item.weekday),
						time: item.startTime.slice(0, 5)
					})}</span
				>
				<span class="text-muted text-xs"
					>{item.location
						? m.service_place_language({
								place: item.location,
								language: serviceLanguage(item.language)
							})
						: serviceLanguage(item.language)}</span
				>
			</Button>
		{/snippet}
		{#snippet empty()}<EmptyState text={m.no_templates()} />{/snippet}
	</InfiniteList>
</section>

<StaffSheet bind:open={() => open, show} title={selected?.name ?? m.new_template()}>
	{#if open}<TemplateForm
			{branchId}
			template={selected}
			{saved}
			remove={selected ? () => (removing = true) : undefined}
		/>{/if}
</StaffSheet>
<ConfirmAction
	bind:open={removing}
	title={m.remove_template_title({ name: selected?.name ?? '' })}
	description={m.remove_template_description()}
	label={m.remove_template()}
	run={remove}
/>
