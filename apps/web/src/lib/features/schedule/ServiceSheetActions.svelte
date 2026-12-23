<script lang="ts">
	import { api, call } from '$lib/api/api';
	import ConfirmAction from '$lib/components/ConfirmAction.svelte';
	import TextLink from '$lib/components/TextLink.svelte';
	import { serviceDay } from '$lib/components/service-format';
	import { Button } from '$lib/components/ui/button';
	import { toast } from '$lib/components/ui/sonner';
	import { m } from '$lib/paraglide/messages.js';
	import type { GridService } from './schedule-api';

	let {
		service,
		busy,
		onclose,
		onremoved
	}: { service: GridService | null; busy: boolean; onclose: () => void; onremoved: () => void } =
		$props();
	let removing = $state(false);
	async function remove() {
		if (!service) return;
		await call(api.services({ id: service.id }).delete());
		toast.success(m.service_removed());
		onremoved();
	}
</script>

{#if service}
	<div class="flex flex-wrap gap-x-5 gap-y-2">
		<TextLink href={'/services/' + service.id + '/attendance'} onclick={onclose}
			>{m.attendance()}</TextLink
		>
		{#if new Date(service.startsAt).getTime() < Date.now()}
			<TextLink href={'/my-services/' + service.id} onclick={onclose}>{m.write_summary()}</TextLink>
		{/if}
	</div>
{/if}
<div class="flex flex-wrap justify-between gap-2">
	<Button type="submit" loading={busy}>{m.save()}</Button>
	{#if service}
		<Button variant="danger-outline" disabled={busy} onclick={() => (removing = true)}
			>{m.remove_service_date()}</Button
		>
	{/if}
</div>
{#if service}
	<ConfirmAction
		bind:open={removing}
		title={m.remove_service_date_title({
			name: service.name,
			date: serviceDay(service.startsAt, service.timezone, true)
		})}
		label={m.remove_service_date()}
		run={remove}
	/>
{/if}
