<script lang="ts">
	import { grantRoleInput, type GrantRoleInput } from '@grii/shared';
	import { api, ApiError, call } from '$lib/api/api';
	import { fieldError } from '$lib/utils/field-error';
	import { m } from '$lib/paraglide/messages.js';
	import { focusFirstInvalid, issueFields, type FieldErrors } from '$lib/utils/form';
	import { session, type BranchChoice } from '$lib/api/session.svelte';
	import BlockError from '../../components/BlockError.svelte';
	import BranchSwitcher from '../branches/BranchSwitcher.svelte';
	import Field from '../../components/Field.svelte';
	import PersonPicker from '../people/PersonPicker.svelte';
	import { Button } from '../../components/ui/button';
	import { Input } from '../../components/ui/input';
	import { Label } from '../../components/ui/label';
	import * as Radio from '../../components/ui/radio-group';
	import { toast } from '../../components/ui/sonner';

	let {
		busy = $bindable(false),
		usherBranch,
		onsaved,
		oncancel
	}: {
		busy?: boolean;
		usherBranch?: string;
		onsaved: (id: string) => void;
		oncancel: () => void;
	} = $props();
	const actor = $derived(session.actor);
	let personId = $state('');
	let email = $state('');
	// The login is the person's email, so one already on record cannot be changed here.
	let emailOnRecord = $state(false);
	let role = $state<GrantRoleInput['role']>('branch_admin');
	let branch = $state<BranchChoice | null>(null);
	let errors = $state<FieldErrors>({});
	let failed = $state(false);
	let missing = $state(false);
	let form: HTMLFormElement;

	function changed(field: string) {
		delete errors[field];
		missing = failed = false;
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (busy || missing) return;
		errors = {};
		failed = false;
		const parsed = grantRoleInput.safeParse({
			personId,
			email,
			role: usherBranch ? 'usher' : role,
			branchId: usherBranch ?? (role !== 'superadmin' ? (branch?.id ?? null) : null)
		});
		if (!parsed.success) {
			errors = issueFields(parsed.error);
			if (errors.personId && !personId) errors.personId = 'error_person_required';
			if (errors.branchId && !branch) errors.branchId = 'error_staff_branch_required';
			await focusFirstInvalid(form);
			return;
		}
		busy = true;
		try {
			await call(api.staff.post(parsed.data));
		} catch (cause) {
			if (cause instanceof ApiError && cause.status === 404) missing = true;
			else if (cause instanceof ApiError && cause.fields) errors = cause.fields;
			else failed = true;
			return;
		} finally {
			busy = false;
			if (Object.keys(errors).length) await focusFirstInvalid(form);
		}
		toast.success(m.role_granted());
		onsaved(personId);
	}
</script>

<form bind:this={form} method="post" novalidate onsubmit={submit} class="grid gap-4">
	<fieldset disabled={busy} class="grid min-w-0 gap-4">
		<PersonPicker
			branchId={usherBranch}
			error={errors.personId}
			onchange={async (id) => {
				personId = id;
				emailOnRecord = false;
				if (usherBranch) email = '';
				if (id) {
					const person = await call(api.people({ id }).get()).catch(() => null);
					if (person?.email && personId === id) {
						email = person.email;
						emailOnRecord = true;
					}
				}
				changed('personId');
				delete errors.role;
				if (errors.email === 'error_email_mismatch') delete errors.email;
			}}
		/>
		<Field id="staff-email" label={m.login_email()} error={errors.email}>
			{#snippet children(props)}
				<Input
					{...props}
					type="email"
					required
					autocomplete="off"
					readonly={emailOnRecord}
					bind:value={email}
					oninput={() => changed('email')}
				/>
			{/snippet}
		</Field>
		{#if !usherBranch}<fieldset>
				<legend id="staff-role" class="font-medium">{m.role()}</legend>
				<Radio.Root
					value={role}
					onValueChange={(next) => {
						if (next === 'superadmin' || next === 'branch_admin' || next === 'pastor') role = next;
						changed('role');
						changed('branchId');
					}}
					aria-labelledby="staff-role"
					aria-invalid={errors.role ? true : undefined}
					aria-describedby={errors.role ? 'staff-role-error' : undefined}
				>
					{#each ['branch_admin', 'superadmin', 'pastor'] as option (option)}
						<div class="flex min-h-8 items-center gap-2">
							<Radio.Item id={'staff-' + option} value={option} />
							<Label for={'staff-' + option}
								>{option === 'superadmin'
									? m.superadmin()
									: option === 'pastor'
										? m.pastor()
										: m.branch_admin()}</Label
							>
						</div>
					{/each}
				</Radio.Root>
				{#if errors.role}<small class="text-negative" id="staff-role-error"
						>{fieldError(errors.role)}</small
					>{/if}
			</fieldset>
			{#if role !== 'superadmin' && actor}
				<Field id="staff-branch" label={m.branch()} error={errors.branchId}>
					{#snippet children(props)}
						<BranchSwitcher
							{...props}
							{actor}
							superadmin
							allowAll={false}
							selection={branch}
							onchoose={(next) => {
								branch = next;
								changed('branchId');
								changed('role');
							}}
						/>
					{/snippet}
				</Field>
			{/if}
		{/if}
	</fieldset>
	{#if missing}<BlockError text={m.grant_target_not_found()} />
	{:else if failed}<BlockError
			text={m.grant_role_error()}
			onretry={() => form.requestSubmit()}
		/>{/if}
	<div class="flex flex-wrap justify-end gap-2">
		<Button variant="secondary" disabled={busy} onclick={oncancel}>{m.cancel()}</Button>
		<Button type="submit" disabled={missing} loading={busy}
			>{usherBranch ? m.add_usher() : m.grant_role()}</Button
		>
	</div>
</form>
