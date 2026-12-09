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

	let { branchId }: { branchId: string } = $props();
	let selected = $state<ServiceTemplate | null>(null);
	let open = $state(false),
		removing = $state(false),
		revision = $state(0);

	function edit(template: ServiceTemplate | null) {
		selected = template;
		open = true;
	}
	function saved() {
		open = false;
		revision++;
	}
	async function remove() {
		if (!selected) return;
		await call(api['service-templates']({ id: selected.id }).delete());
		toast.success(m.template_removed());
		saved();
	}
</script>

<div class="grid gap-4">
	<div><Button onclick={() => edit(null)}>{m.new_template()}</Button></div>
	<section class="border-border rounded-lg border px-3">
		<InfiniteList
			load={(cursor) => loadTemplates(branchId, cursor)}
			resetKey={revision}
			key={(item) => item.id}
			errorText={m.templates_load_error()}
		>
			{#snippet row(item)}
				<Button
					variant="tertiary"
					class="border-rule min-h-12 w-full justify-start rounded-none border-b px-1 text-start [&>span]:flex-wrap [&>span]:justify-start"
					onclick={() => edit(item)}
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
</div>

<StaffSheet bind:open title={selected?.name ?? m.new_template()}>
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
