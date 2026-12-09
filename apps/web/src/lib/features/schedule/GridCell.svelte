<script lang="ts" module>
	import type { ServiceSpeaker } from '$lib/components/service-format';
	export type ServiceGridCell = {
		status: 'draft' | 'published';
		joint: boolean;
		editable: boolean;
		speaker: ServiceSpeaker | null;
		worshipLeader: string | null;
	};
</script>

<script lang="ts">
	import Avatar from '$lib/components/Avatar.svelte';
	import StatusPill from '$lib/components/StatusPill.svelte';
	import { Button } from '$lib/components/ui/button';
	import { m } from '$lib/paraglide/messages.js';

	let { cell, open }: { cell: ServiceGridCell | null; open?: () => void } = $props();
</script>

{#snippet contents(service: ServiceGridCell)}
	{#if service.speaker}
		<span class="flex items-start gap-2">
			{#if !service.speaker.visiting}
				<Avatar name={service.speaker.name} src={service.speaker.photoUrl} size={32} />
			{/if}
			<span class="min-w-0">
				<span class="block font-medium">{service.speaker.name}</span>
				{#if service.speaker.visiting}<StatusPill tone="neutral" label={m.visiting_short()} />{/if}
			</span>
		</span>
	{:else if service.editable}
		<span class="font-medium underline underline-offset-2">{m.add_speaker()}</span>
	{/if}
	{#if service.worshipLeader}
		<span class="text-muted text-xs">{m.worship_led_by({ name: service.worshipLeader })}</span>
	{/if}
	<span class="block">
		{#if service.joint}<StatusPill tone="neutral" label={m.service_joint()} />
		{:else if service.status === 'published'}<StatusPill
				tone="positive"
				label={m.service_published()}
			/>
		{:else}<StatusPill tone="neutral" label={m.service_draft()} />{/if}
	</span>
{/snippet}

{#if cell?.editable}
	<Button
		variant="tertiary"
		onclick={open}
		class="w-full justify-start p-2 text-start font-normal [&>span]:grid [&>span]:w-full [&>span]:justify-start [&>span]:gap-1"
	>
		{@render contents(cell)}
	</Button>
{:else if cell}
	<div class="grid gap-1 p-2 wrap-anywhere">{@render contents(cell)}</div>
{:else}
	<div class="text-muted p-2">{m.missing_value()}</div>
{/if}
