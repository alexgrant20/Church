<script lang="ts">
	import TextField from '$lib/components/TextField.svelte';
	import MarkdownEditor from '$lib/components/MarkdownEditor.svelte';
	import ChoiceField from '$lib/components/ChoiceField.svelte';
	import { m } from '$lib/paraglide/messages.js';
	import type { FieldErrors } from '$lib/utils/form';
	import type { EventDraft } from './event-fields';
	let { value = $bindable(), errors }: { value: EventDraft; errors: FieldErrors } = $props();
</script>

<section class="grid gap-3">
	<h2 class="font-semibold">{m.setup_details()}</h2>
	<TextField label={m.setup_title()} bind:value={value.title} error={errors.title} />
	<TextField label={m.service_location()} bind:value={value.location} error={errors.location} />
	<MarkdownEditor
		label={m.setup_description()}
		density="staff"
		bind:value={value.description}
		error={errors.description}
	/>
	<ChoiceField
		label={m.setup_audience()}
		error={errors.audience}
		bind:value={value.audience}
		options={[
			{ value: 'public', label: m.setup_public() },
			{ value: 'members', label: m.event_members_only() }
		]}
	/>
</section>
