<script lang="ts">
	import { personUpdateInput } from '@grii/shared';
	import { untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { api, ApiError, call } from '$lib/api/api';
	import { m } from '$lib/paraglide/messages.js';
	import { getPerson, type PersonDetail } from '$lib/features/people/person-detail';
	import { focusFirstInvalid, issueFields, type FieldErrors } from '$lib/utils/form';
	import { distributeErrors, type PersonDraft } from '$lib/features/people/person-form';
	import BlockError from '../../components/BlockError.svelte';
	import PersonFields from './PersonFields.svelte';
	import TextLink from '../../components/TextLink.svelte';
	import { Button } from '../../components/ui/button';
	import { toast } from '../../components/ui/sonner';

	let { person }: { person: PersonDetail } = $props();
	let draft = $state<PersonDraft>(untrack(() => person));
	let savedIdentity = $state(untrack(() => identityOf(person)));
	let version = $state(untrack(() => person.updatedAt));
	let errors = $state<FieldErrors>({});
	let busy = $state(false);
	let conflict = $state(false);
	let message = $state('');
	let form: HTMLFormElement;

	function identityOf({ identityType, identityMasked }: PersonDetail) {
		return identityType && identityMasked
			? { type: identityType, masked: identityMasked }
			: undefined;
	}

	function showErrors(fields: FieldErrors) {
		[errors] = distributeErrors(fields, [draft]);
		if (!Object.keys(errors).length) message = m.save_error();
		return focusFirstInvalid(form);
	}

	async function reload() {
		if (busy) return;
		busy = true;
		try {
			const latest = await getPerson(person.id);
			draft = latest;
			savedIdentity = identityOf(latest);
			version = latest.updatedAt;
			conflict = false;
			message = '';
			errors = {};
		} catch (cause) {
			message =
				cause instanceof ApiError && cause.status === 404
					? m.person_not_found()
					: m.load_person_error();
		} finally {
			busy = false;
		}
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (busy || conflict) return;
		message = '';
		const { identityType, identityNumber, ...fields } = draft;
		const remove = identityType === null && identityNumber === null && savedIdentity;
		const typeChanged = identityType !== (savedIdentity?.type ?? null);
		if (typeChanged && !remove && !identityNumber?.trim())
			return showErrors({ identityNumber: 'error_required' });
		const identity = remove || identityNumber?.trim() ? { identityType, identityNumber } : {};
		const parsed = personUpdateInput.safeParse({ ...fields, ...identity, updatedAt: version });
		if (!parsed.success) return showErrors(issueFields(parsed.error));
		busy = true;
		try {
			await call(api.people({ id: person.id }).patch(parsed.data));
		} catch (cause) {
			busy = false;
			if (cause instanceof ApiError && cause.status === 409) conflict = true;
			else if (cause instanceof ApiError && cause.fields) await showErrors(cause.fields);
			else
				message =
					cause instanceof ApiError && cause.status === 404 ? m.person_not_found() : m.save_error();
			return;
		}
		toast.success(m.saved());
		await goto(resolve('/(admin)/people/[id]', { id: person.id }));
	}
</script>

<form bind:this={form} method="post" novalidate onsubmit={submit} class="mt-6 grid max-w-3xl gap-6">
	<fieldset disabled={busy}>
		<PersonFields
			value={draft}
			{savedIdentity}
			{errors}
			onchange={(value, remaining) => {
				draft = value;
				errors = remaining;
			}}
		/>
	</fieldset>
	{#if conflict}
		<div class="grid justify-items-start gap-2">
			<p role="alert">{message || m.person_conflict()}</p>
			<Button variant="secondary" disabled={busy} onclick={reload}>{m.reload()}</Button>
		</div>
	{:else if message}
		<BlockError text={message} onretry={() => form.requestSubmit()} />
	{/if}
	<div class="border-rule flex flex-wrap items-center gap-4 border-t pt-4">
		<Button type="submit" loading={busy} disabled={conflict}>{m.save()}</Button>
		<TextLink href={'/people/' + person.id}>{m.cancel()}</TextLink>
	</div>
</form>
