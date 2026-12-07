<script lang="ts">
	import EllipsisVertical from '@lucide/svelte/icons/ellipsis-vertical';
	import { api, ApiError, call } from '$lib/api/api';
	import { fieldError } from '$lib/utils/field-error';
	import { m } from '$lib/paraglide/messages.js';
	import { roleLabel, type StaffPerson, type StaffRole } from '$lib/features/staff/staff';
	import BlockError from '../../components/BlockError.svelte';
	import StatusPill from '../../components/StatusPill.svelte';
	import * as Alert from '../../components/ui/alert-dialog';
	import * as Menu from '../../components/ui/dropdown-menu';
	import { toast } from '../../components/ui/sonner';

	let {
		person,
		role,
		onremoved
	}: {
		person: StaffPerson;
		role: StaffRole;
		onremoved: (id: string) => void;
	} = $props();
	const label = $derived(roleLabel(role));
	let trigger = $state<HTMLButtonElement | null>(null);
	let open = $state(false);
	let busy = $state(false);
	let error = $state('');
	let retry = $state(false);

	async function remove() {
		if (busy) return;
		busy = true;
		error = '';
		try {
			await call(api.staff.roles({ id: role.id }).delete());
		} catch (cause) {
			retry = false;
			if (cause instanceof ApiError && cause.status === 404) error = m.role_not_found();
			else if (cause instanceof ApiError && cause.fields?.role)
				error = fieldError(cause.fields.role);
			else {
				error = m.remove_role_error();
				retry = true;
			}
			return;
		} finally {
			busy = false;
		}
		open = false;
		toast.success(m.role_removed());
		onremoved(person.personId);
	}
</script>

<div class="flex flex-wrap items-center justify-between gap-2">
	<StatusPill tone="neutral" {label} />
	<Menu.Root>
		<Menu.Trigger
			bind:ref={trigger}
			class="ui-icon-button"
			aria-label={m.role_actions({ role: label, name: person.fullName })}
		>
			<EllipsisVertical aria-hidden="true" />
		</Menu.Trigger>
		<Menu.Content
			align="end"
			onCloseAutoFocus={(event) => {
				if (open) event.preventDefault();
			}}
		>
			<Menu.Item
				variant="destructive"
				onSelect={() => {
					error = '';
					open = true;
				}}>{m.remove_role()}</Menu.Item
			>
		</Menu.Content>
	</Menu.Root>
</div>
<Alert.Root bind:open>
	<Alert.Content
		escapeKeydownBehavior={busy ? 'ignore' : 'close'}
		onCloseAutoFocus={(event) => {
			event.preventDefault();
			trigger?.focus();
		}}
	>
		<Alert.Title class="wrap-anywhere"
			>{m.confirm_remove_role({ role: label, name: person.fullName })}</Alert.Title
		>
		<Alert.Description
			>{person.roles.length === 1
				? m.remove_last_role_description()
				: m.remove_role_description()}</Alert.Description
		>
		{#if error}<BlockError text={error} onretry={retry ? remove : undefined} />{/if}
		<Alert.Footer>
			<Alert.Cancel disabled={busy}>{m.cancel()}</Alert.Cancel>
			{#if !error}<Alert.Action disabled={busy} aria-busy={busy} onclick={remove}
					>{m.remove_role()}</Alert.Action
				>{/if}
		</Alert.Footer>
	</Alert.Content>
</Alert.Root>
