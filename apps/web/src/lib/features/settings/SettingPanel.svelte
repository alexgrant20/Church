<script lang="ts">
	import type { SettingKey, SettingValue } from '@grii/shared';
	import { untrack } from 'svelte';
	import { api, ApiError, call } from '$lib/api/api';
	import ChoiceField from '$lib/components/ChoiceField.svelte';
	import ConfirmAction from '$lib/components/ConfirmAction.svelte';
	import MarkdownEditor from '$lib/components/MarkdownEditor.svelte';
	import StatusPill from '$lib/components/StatusPill.svelte';
	import TextField from '$lib/components/TextField.svelte';
	import { Button } from '$lib/components/ui/button';
	import { toast } from '$lib/components/ui/sonner';
	import { m } from '$lib/paraglide/messages.js';
	import {
		currenciesForSelect,
		loadSettings,
		parseSetting,
		settingsHelp,
		settingsTitles
	} from './settings';

	type Entry = { value: SettingValue<SettingKey>; source: 'branch' | 'church' | 'default' };
	let { key, branchId, initial }: { key: SettingKey; branchId: string | null; initial: Entry } =
		$props();
	let current = $state(untrack(() => initial));
	let value = $state(untrack(() => String(initial.value)));
	let invalid = $state<string>();
	let failed = $state(false);
	let busy = $state(false);
	let resetting = $state(false);
	const label = $derived(settingsTitles[key]());
	const sourceLabels = {
		branch: m.settings_source_branch,
		church: m.settings_source_church,
		default: m.settings_source_default
	};
	const canReset = $derived(current.source === (branchId ? 'branch' : 'church'));

	function update(entry: Entry) {
		current = entry;
		value = String(entry.value);
		toast.success(m.saved());
	}
	async function save(event: SubmitEvent) {
		event.preventDefault();
		if (busy) return;
		failed = false;
		invalid = undefined;
		const parsed = parseSetting(key, value);
		if (!parsed.success) {
			invalid = parsed.error.issues[0].message;
			return;
		}
		busy = true;
		try {
			update(await call(api.settings({ key }).put({ branchId, value: parsed.data })));
		} catch (error) {
			invalid = error instanceof ApiError ? error.fields?.value : undefined;
			failed = !invalid;
		} finally {
			busy = false;
		}
	}
	async function reset() {
		await call(
			api.settings({ key }).delete(undefined, { query: { branchId: branchId ?? undefined } })
		);
		update((await loadSettings(branchId))[key]);
		invalid = undefined;
		failed = false;
	}
</script>

<section
	aria-label={label}
	class="grid gap-3 py-6 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:gap-6"
>
	<div class="grid content-start gap-1">
		<h2 class="text-base font-medium">{label}</h2>
		<p class="text-muted">{settingsHelp[key]()}</p>
	</div>
	<form class="bg-raised grid min-w-0 gap-3 rounded-2xl p-4" onsubmit={save} novalidate>
		{#if key === 'payments.counterInstructions'}
			<MarkdownEditor {label} density="staff" bind:value error={invalid} />
		{:else if key === 'payments.currency'}
			<ChoiceField
				{label}
				bind:value
				options={currenciesForSelect}
				error={invalid}
				disabled={busy}
			/>
		{:else}<TextField {label} bind:value error={invalid} disabled={busy} />{/if}
		{#if failed}<p role="alert" class="text-negative">{m.save_error()}</p>{/if}
		<div class="flex flex-wrap items-center gap-2">
			<StatusPill tone="neutral" label={sourceLabels[current.source]()} />
			<Button type="submit" variant="secondary" loading={busy}>{m.save()}</Button>
			{#if canReset}<Button variant="tertiary" disabled={busy} onclick={() => (resetting = true)}
					>{m.reset()}</Button
				>{/if}
		</div>
	</form>
</section>
<ConfirmAction
	bind:open={resetting}
	title={m.settings_reset_title({ setting: label })}
	label={m.reset()}
	run={reset}
/>
