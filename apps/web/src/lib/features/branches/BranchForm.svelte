<script lang="ts">
	import { branchInput, branchUpdateInput } from '@grii/shared';
	import { untrack } from 'svelte';
	import { z } from 'zod';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { api, ApiError, call } from '$lib/api/api';
	import { getBranch, type Branch } from '$lib/features/branches/branch';
	import { m } from '$lib/paraglide/messages.js';
	import { focusFirstInvalid, issueFields, type FieldErrors } from '$lib/utils/form';
	import { session } from '$lib/api/session.svelte';
	import BlockError from '../../components/BlockError.svelte';
	import Field from '../../components/Field.svelte';
	import TextLink from '../../components/TextLink.svelte';
	import { Button } from '../../components/ui/button';
	import { Input } from '../../components/ui/input';
	import * as Select from '../../components/ui/select';
	import { toast } from '../../components/ui/sonner';

	let { branch }: { branch?: Branch } = $props();
	const initial = untrack(() => branch);
	let current = $state(initial);
	let draft = $state<z.input<typeof branchInput>>(
		initial ? { ...initial } : { code: '', name: '', addressLine: '', city: '', timezone: '' }
	);
	const textFields = [
		{ key: 'code', label: m.branch_code },
		{ key: 'name', label: m.name },
		{ key: 'addressLine', label: m.address },
		{ key: 'city', label: m.city }
	] as const;
	const zones = Intl.supportedValuesOf('timeZone')
		.sort((a, b) => Number(b.startsWith('Asia/')) - Number(a.startsWith('Asia/')))
		.map((value) => ({ value, label: value }));
	let form: HTMLFormElement;
	let errors = $state<FieldErrors>({});
	let busy = $state(false);
	let conflict = $state(false);
	let missing = $state(false);
	let message = $state('');

	async function reload() {
		if (!current || busy) return;
		busy = true;
		try {
			current = await getBranch(current.id);
			draft = { ...current };
			conflict = false;
			errors = {};
			message = '';
		} catch (error) {
			missing = error instanceof ApiError && error.status === 404;
			message = m.load_branch_error();
		} finally {
			busy = false;
		}
	}

	function save() {
		if (!current) return call(api.branches.post(branchInput.parse(draft)));
		const fields = branchUpdateInput.parse({ ...draft, updatedAt: current.updatedAt });
		return call(api.branches({ id: current.id }).patch(fields));
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (busy || conflict || missing) return;
		message = '';
		errors = {};
		busy = true;
		try {
			const saved = await save();
			session.branchSaved(saved);
		} catch (cause) {
			busy = false;
			if (cause instanceof ApiError && cause.status === 409) conflict = true;
			else if (cause instanceof ApiError && cause.status === 404) missing = true;
			else if (cause instanceof z.ZodError || (cause instanceof ApiError && cause.fields)) {
				errors = cause instanceof z.ZodError ? issueFields(cause) : (cause.fields ?? {});
				await focusFirstInvalid(form);
			} else message = m.save_branch_error();
			return;
		}
		toast.success(m.saved());
		await goto(resolve('/(admin)/branches'));
	}
</script>

<section
	class="mx-auto mt-8 grid max-w-6xl items-start gap-4 min-[641px]:grid-cols-[minmax(0,9fr)_minmax(0,14fr)]"
>
	<div>
		<h2 class="text-base font-medium">{m.branch_details()}</h2>
		<p class="text-muted mt-1">{m.branch_settings_hint()}</p>
	</div>
	<form
		bind:this={form}
		method="post"
		novalidate
		onsubmit={submit}
		class="bg-raised grid min-w-0 gap-4 rounded-2xl p-4"
	>
		<fieldset class="grid gap-4" disabled={busy || missing}>
			{#each textFields as { key, label } (key)}
				<Field
					id={'branch-' + key}
					label={label()}
					error={errors[key]}
					description={key === 'code' ? m.branch_code_hint() : undefined}
				>
					{#snippet children(props)}
						<div class="bg-surface rounded-[0.625rem]">
							<Input
								{...props}
								required
								readonly={key === 'code' && !!current}
								class={key === 'code' ? 'font-mono' : undefined}
								bind:value={draft[key]}
								oninput={() => delete errors[key]}
							/>
						</div>
					{/snippet}
				</Field>
			{/each}
			<Field id="branch-timezone" label={m.time_zone()} error={errors.timezone}>
				{#snippet children(props)}
					<Select.Root
						type="single"
						items={zones}
						bind:value={draft.timezone}
						onValueChange={() => delete errors.timezone}
					>
						<Select.Trigger {...props} aria-required="true" class="bg-surface">
							<Select.Value placeholder={m.choose_time_zone()} />
						</Select.Trigger>
						<Select.Content class="max-w-[calc(100vw-2rem)]">
							{#each zones as zone (zone.value)}<Select.Item {...zone} />{/each}
						</Select.Content>
					</Select.Root>
				{/snippet}
			</Field>
		</fieldset>
		{#if missing}
			<BlockError text={m.branch_not_found()} />
		{:else if conflict}
			<div class="grid justify-items-start gap-2">
				<p role="alert">{message || m.branch_conflict()}</p>
				<Button variant="secondary" disabled={busy} onclick={reload}>{m.reload()}</Button>
			</div>
		{:else if message}
			<BlockError text={message} onretry={() => form.requestSubmit()} />
		{/if}
		<div class="flex flex-wrap items-center gap-4">
			<Button type="submit" loading={busy} disabled={conflict || missing}>{m.save()}</Button>
			<TextLink href="/branches">{m.cancel()}</TextLink>
		</div>
	</form>
</section>
