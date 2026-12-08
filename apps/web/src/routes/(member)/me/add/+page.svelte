<script lang="ts">
	import { personInput } from '@grii/shared';
	import { ZodError } from 'zod';
	import { api, ApiError, call } from '$lib/api/api';
	import { session } from '$lib/api/session.svelte';
	import BlockError from '$lib/components/BlockError.svelte';
	import PageTitle from '$lib/components/PageTitle.svelte';
	import TextLink from '$lib/components/TextLink.svelte';
	import { Button } from '$lib/components/ui/button';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import { getMyPerson } from '$lib/features/member/member';
	import PersonFields from '$lib/features/people/PersonFields.svelte';
	import { personError } from '$lib/features/people/person-form';
	import { emptyPerson, type RegisterBlock } from '$lib/features/register/register-draft';
	import { m } from '$lib/paraglide/messages.js';
	import { fieldError } from '$lib/utils/field-error';
	import { focusFirstInvalid, issueFields } from '$lib/utils/form';

	// The new person starts at the adult's own address.
	let start = $state(getMyPerson(session.actor!.personId).then((self) => emptyPerson(self)));
	let busy = $state(false);
	let done = $state(false);
	let message = $state('');
	let form = $state<HTMLFormElement>();

	async function submit(block: RegisterBlock) {
		if (busy) return;
		busy = true;
		message = '';
		try {
			const { value } = block;
			const identityType = value.identityNumber ? value.identityType : null;
			await call(api.me.additions.post(personInput.parse({ ...value, identityType })));
			done = true;
		} catch (cause) {
			const fields =
				cause instanceof ZodError
					? issueFields(cause)
					: cause instanceof ApiError
						? cause.fields
						: undefined;
			if (fields)
				block.errors = Object.fromEntries(
					Object.entries(fields).map(([key, code]) => [key, personError(key, code, block.value)])
				);
			else message = fieldError(cause instanceof ApiError ? cause.code : 'error_unexpected');
			if (form) await focusFirstInvalid(form);
		} finally {
			busy = false;
		}
	}
</script>

<svelte:head><title>{m.add_a_person()}</title></svelte:head>
<TextLink href="/me" class="mb-3 inline-block">{m.my_household()}</TextLink>
<PageTitle title={m.add_a_person()} />
{#if done}
	<p class="mt-6">{m.addition_sent()}</p>
{:else}
	{#await start}
		<div role="status" aria-label={m.loading()}><Skeleton class="mt-6 h-40 w-full" /></div>
	{:then block}
		<form
			bind:this={form}
			method="post"
			novalidate
			class="mt-6 grid gap-6"
			onsubmit={(event) => {
				event.preventDefault();
				void submit(block);
			}}
		>
			<fieldset disabled={busy} class="min-w-0">
				<PersonFields
					value={block.value}
					errors={block.errors}
					hidden={['email']}
					onchange={(value, errors) => {
						block.value = value;
						block.errors = errors;
					}}
				/>
			</fieldset>
			{#if message}<p role="alert" class="text-negative">{message}</p>{/if}
			<Button type="submit" class="min-h-14 w-full" loading={busy} disabled={busy}
				>{m.send_for_approval()}</Button
			>
		</form>
	{:catch}
		<BlockError text={m.load_person_error()} onretry={() => location.reload()} />
	{/await}
{/if}
