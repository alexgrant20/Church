<script lang="ts">
	import { householdInput, personInput } from '@grii/shared';
	import { ZodError } from 'zod';
	import { tick } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import type { Pathname } from '$app/types';
	import { api, ApiError, call } from '$lib/api/api';
	import { focusFirstInvalid, issueFields, type FieldErrors } from '$lib/utils/form';
	import { blankPerson, distributeErrors } from '$lib/features/people/person-form';
	import { m } from '$lib/paraglide/messages.js';
	import { getLocale } from '$lib/paraglide/runtime.js';
	import { session, type BranchChoice } from '$lib/api/session.svelte';
	import BlockError from '../../components/BlockError.svelte';
	import BranchSwitcher from '../branches/BranchSwitcher.svelte';
	import Field from '../../components/Field.svelte';
	import PageTitle from '../../components/PageTitle.svelte';
	import PersonFields from './PersonFields.svelte';
	import TextLink from '../../components/TextLink.svelte';
	import { Button } from '../../components/ui/button';
	import { toast } from '../../components/ui/sonner';

	let { householdId, from }: { householdId?: string; from?: string } = $props();
	const title = $derived(householdId ? m.add_person() : m.new_household());
	const actor = $derived(session.actor);
	const superadmin = $derived(actor?.roles.some(({ role }) => role === 'superadmin') ?? false);
	const showBranch = $derived(!householdId && (superadmin || (actor?.roles.length ?? 0) > 1));
	const number = new Intl.NumberFormat(getLocale());
	let branch = $state<BranchChoice | null>(
		session.currentBranchId
			? { id: session.currentBranchId, name: session.currentBranchName ?? '' }
			: null
	);
	let branchError = $state('');
	let sequence = 0;
	function newBlock() {
		return { key: sequence++, value: blankPerson(), errors: {} as FieldErrors };
	}
	let blocks = $state([newBlock()]);
	let busy = $state(false);
	let message = $state('');
	let form: HTMLFormElement;
	let addButton = $state<HTMLButtonElement | null>(null);

	async function removeBlock(index: number) {
		blocks.splice(index, 1);
		await tick();
		addButton?.focus();
	}

	function showErrors(fields: FieldErrors) {
		branchError =
			fields.branchId === 'error_invalid' && !branch ? 'error_branch_required' : fields.branchId;
		const errors = distributeErrors(
			fields,
			blocks.map((block) => block.value)
		);
		blocks.forEach((block, i) => {
			block.errors = errors[i];
		});
		if (!branchError && !errors.some((block) => Object.keys(block).length))
			message = m.save_error();
		return focusFirstInvalid(form);
	}

	async function save() {
		if (householdId) {
			const person = personInput.parse(blocks[0].value);
			return (await call(api.households({ id: householdId }).people.post(person))).id;
		}
		const household = householdInput.parse({
			branchId: branch?.id ?? '',
			people: blocks.map((block) => block.value)
		});
		return (await call(api.households.post(household))).people[0].id;
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (busy) return;
		busy = true;
		message = '';
		let id: string;
		try {
			id = await save();
		} catch (cause) {
			busy = false;
			if (cause instanceof ZodError) await showErrors(issueFields(cause));
			else if (cause instanceof ApiError && cause.fields) await showErrors(cause.fields);
			else if (cause instanceof ApiError && cause.code === 'error_not_found') {
				if (householdId) message = m.household_not_found();
				else await showErrors({ branchId: 'error_branch_not_found' });
			} else if (!(cause instanceof ApiError && cause.status === 401)) {
				message = householdId ? m.add_person_error() : m.save_household_error();
			}
			return;
		}
		toast.success(m.saved());
		await goto(resolve(('/people/' + id) as Pathname));
	}
</script>

<svelte:head><title>{title}</title></svelte:head>
<PageTitle {title} />
<form bind:this={form} method="post" novalidate onsubmit={submit} class="mt-6 grid max-w-3xl gap-6">
	{#if showBranch && actor}
		<fieldset class="max-w-sm" disabled={busy}>
			<Field id="household-branch" label={m.branch()} error={branchError}>
				{#snippet children(props)}
					<BranchSwitcher
						{...props}
						{actor}
						{superadmin}
						allowAll={false}
						selection={branch}
						onchoose={(next) => {
							branch = next;
							branchError = '';
						}}
					/>
				{/snippet}
			</Field>
		</fieldset>
	{/if}
	{#each blocks as block, index (block.key)}
		<fieldset
			disabled={busy}
			aria-labelledby={!householdId ? 'person-' + block.key : undefined}
			class:border-t={!householdId}
			class="border-rule min-w-0"
		>
			{#if !householdId}
				<div class="mt-4 mb-4 flex min-h-8 items-center justify-between gap-3">
					<h2 id={'person-' + block.key}>
						{m.person_number({ number: number.format(index + 1) })}
					</h2>
					{#if index > 0}
						<Button variant="tertiary" onclick={() => removeBlock(index)}>{m.remove()}</Button>
					{/if}
				</div>
			{/if}
			<PersonFields
				value={block.value}
				errors={block.errors}
				onchange={(value, errors) => {
					block.value = value;
					block.errors = errors;
				}}
			/>
		</fieldset>
	{/each}
	{#if !householdId}
		{#if blocks.length < 20}
			<Button
				bind:ref={addButton}
				variant="tertiary"
				disabled={busy}
				onclick={() => blocks.push(newBlock())}
			>
				{m.add_another_person()}
			</Button>
		{:else}
			<p>{m.household_form_limit()}</p>
		{/if}
	{/if}
	{#if message}<BlockError text={message} onretry={() => form.requestSubmit()} />{/if}
	<div class="border-rule flex flex-wrap items-center gap-4 border-t pt-4">
		<Button type="submit" loading={busy}
			>{householdId ? m.add_to_household() : m.save_household()}</Button
		>
		{#if householdId}
			<TextLink href={from ? '/people/' + from : '/people'}
				>{from ? m.back_to_person() : m.back_to_people()}</TextLink
			>
		{/if}
	</div>
</form>
