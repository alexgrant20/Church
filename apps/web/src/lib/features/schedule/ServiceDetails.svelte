<script lang="ts">
	import { m } from '$lib/paraglide/messages.js';
	import { serviceLanguage } from '$lib/components/service-format';
	import type { GridService } from './schedule-api';
	let { service }: { service: GridService } = $props();
	const fields = $derived([
		{ label: m.speaker_label(), value: service.speaker?.fullName ?? service.speaker?.visitingName },
		{ label: m.worship_leader_label(), value: service.worshipLeader },
		{ label: m.service_location(), value: service.location },
		{ label: m.service_language(), value: serviceLanguage(service.language) }
	]);
</script>

<p class="font-semibold">{m.service_hosted_by({ branch: service.hostBranchName })}</p>
<dl class="grid gap-2">
	{#each fields as field (field.label)}
		<div class="wrap-anywhere">
			<dt class="text-muted text-xs">{field.label}</dt>
			<dd>{field.value ?? m.missing_value()}</dd>
		</div>
	{/each}
</dl>
