<script lang="ts">
	import { templateInput } from '@grii/shared';
	import { api, ApiError, call } from '$lib/api/api';
	import { m } from '$lib/paraglide/messages.js';
	import { focusFirstInvalid, issueFields, type FieldErrors } from '$lib/utils/form';
	import TextField from '$lib/components/TextField.svelte';
	import TimeField from '$lib/components/TimeField.svelte';
	import ChoiceField from '$lib/components/ChoiceField.svelte';
	import BlockError from '$lib/components/BlockError.svelte';
	import { Button } from '$lib/components/ui/button';
	import { toast } from '$lib/components/ui/sonner';
	import { languageOptions, weekdayLabel } from './service-options';
	import type { ServiceTemplate } from './schedule-api';

	let {
		branchId,
		template,
		saved,
		remove
	}: {
		branchId: string;
		template: ServiceTemplate | null;
		saved: () => void;
		remove?: () => void;
	} = $props();
	const initial = $derived(template);
	let name = $state(''),
		weekday = $state('0'),
		startTime = $state('08:00');
	let minutes = $state('120'),
		language = $state('id'),
		location = $state('');
	let form: HTMLFormElement;
	let errors = $state<FieldErrors>({});
	let busy = $state(false),
		failed = $state(false);
	const weekdays = Array.from({ length: 7 }, (_, day) => ({
		value: String(day),
		label: weekdayLabel(day)
	}));

	$effect.pre(() => {
		name = initial?.name ?? '';
		weekday = String(initial?.weekday ?? 0);
		startTime = initial?.startTime.slice(0, 5) ?? '08:00';
		minutes = String(initial?.durationMinutes ?? 120);
		language = initial?.language ?? 'id';
		location = initial?.location ?? '';
	});

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (busy) return;
		failed = false;
		errors = {};
		const parsed = templateInput.safeParse({
			name,
			weekday: Number(weekday),
			startTime,
			durationMinutes: Number(minutes),
			language,
			location: location.trim() || null
		});
		if (!parsed.success) {
			errors = issueFields(parsed.error);
			await focusFirstInvalid(form);
			return;
		}
		busy = true;
		try {
			await (template
				? call(api['service-templates']({ id: template.id }).patch(parsed.data))
				: call(api.branches({ id: branchId })['service-templates'].post(parsed.data)));
			toast.success(m.template_saved());
			saved();
		} catch (error) {
			if (error instanceof ApiError && error.fields) errors = error.fields;
			else failed = true;
		} finally {
			busy = false;
			if (Object.keys(errors).length) await focusFirstInvalid(form);
		}
	}
</script>

<form class="grid gap-4" bind:this={form} novalidate onsubmit={submit}>
	<fieldset disabled={busy} class="grid min-w-0 gap-4">
		<TextField label={m.service_name()} bind:value={name} error={errors.name} />
		<ChoiceField
			label={m.template_weekday()}
			bind:value={weekday}
			options={weekdays}
			error={errors.weekday}
		/>
		<TimeField label={m.service_start()} bind:value={startTime} error={errors.startTime} />
		<TextField label={m.template_duration()} bind:value={minutes} error={errors.durationMinutes} />
		<ChoiceField
			label={m.service_language()}
			bind:value={language}
			options={languageOptions()}
			error={errors.language}
		/>
		<TextField label={m.service_location()} bind:value={location} error={errors.location} />
	</fieldset>
	{#if failed}<BlockError
			text={m.template_save_error()}
			onretry={() => form.requestSubmit()}
		/>{/if}
	<div class="flex flex-wrap justify-between gap-2">
		<Button type="submit" loading={busy}>{m.save()}</Button>
		{#if remove}<Button variant="danger-outline" disabled={busy} onclick={remove}
				>{m.remove_template()}</Button
			>{/if}
	</div>
</form>
