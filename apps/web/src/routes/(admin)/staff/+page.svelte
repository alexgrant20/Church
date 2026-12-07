<script lang="ts">
	import { MediaQuery } from 'svelte/reactivity';
	import BlockError from '$lib/components/BlockError.svelte';
	import DataTable from '$lib/components/DataTable.svelte';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import GrantRoleForm from '$lib/features/staff/GrantRoleForm.svelte';
	import InfiniteList from '$lib/components/InfiniteList.svelte';
	import PageTitle from '$lib/components/PageTitle.svelte';
	import StaffRoleActions from '$lib/features/staff/StaffRoleActions.svelte';
	import TextLink from '$lib/components/TextLink.svelte';
	import { Button } from '$lib/components/ui/button';
	import * as Dialog from '$lib/components/ui/dialog';
	import { toast } from '$lib/components/ui/sonner';
	import * as Table from '$lib/components/ui/table';
	import { m } from '$lib/paraglide/messages.js';
	import { session } from '$lib/api/session.svelte';
	import { loadStaff } from '$lib/features/staff/staff';

	const allowed = $derived(session.actor?.roles.some(({ role }) => role === 'superadmin'));
	const phone = new MediaQuery('max-width: 640px');
	const columns = $derived(
		phone.current
			? [{ label: m.staff() }]
			: [
					{ label: m.name(), width: '36%' },
					{ label: m.login_email(), width: '32%' },
					{ label: m.roles() }
				]
	);
	let revision = $state(0);
	let open = $state(false);
	let busy = $state(false);
	let grantButton = $state<HTMLButtonElement | null>(null);

	async function refresh(id: string) {
		open = false;
		revision++;
		grantButton?.focus();
		if (id === session.actor?.personId) {
			try {
				await session.load();
			} catch {
				if (session.actor) toast.error(m.load_access_error());
			}
		}
	}
</script>

<svelte:head><title>{allowed ? m.staff() : m.page_not_found()}</title></svelte:head>
{#if allowed}
	<PageTitle title={m.staff()}>
		{#snippet actions()}
			<Button bind:ref={grantButton} onclick={() => (open = true)}>{m.grant_role()}</Button>
		{/snippet}
	</PageTitle>
	<div class="mt-6">
		<InfiniteList
			load={loadStaff}
			key={(person) => person.personId}
			resetKey={revision}
			errorText={m.load_staff_error()}
			notFoundText={m.page_not_found_message()}
			columns={columns.map((column) => column.width ?? 'minmax(0, 1fr)')}
		>
			{#snippet list(rows)}<DataTable label={m.staff()} {columns} children={rows} />{/snippet}
			{#snippet row(person)}
				<Table.Row>
					{#if !phone.current}
						<Table.Cell class="font-medium">{person.fullName}</Table.Cell>
						<Table.Cell>{person.email}</Table.Cell>
					{/if}
					<Table.Cell>
						<div class={phone.current ? 'flex flex-wrap items-center gap-x-2' : 'grid'}>
							{#if phone.current}
								<span
									class="min-w-[min(7rem,100%)] flex-1 truncate font-medium"
									title={person.fullName}
								>
									{person.fullName}
								</span>
								<small class="order-1 w-full">{person.email}</small>
							{/if}
							{#each person.roles as role, index (role.id)}
								<div
									class={phone.current && index > 0 ? 'order-2 flex w-full justify-end' : undefined}
								>
									<StaffRoleActions {person} {role} onremoved={refresh} />
								</div>
							{/each}
						</div>
					</Table.Cell>
				</Table.Row>
			{/snippet}
			{#snippet empty()}
				<EmptyState text={m.no_staff()} />
				<Button variant="secondary" onclick={() => (open = true)}>{m.grant_role()}</Button>
			{/snippet}
		</InfiniteList>
	</div>
	<Dialog.Root bind:open>
		<Dialog.Content
			showCloseButton={!busy}
			escapeKeydownBehavior={busy ? 'ignore' : 'close'}
			interactOutsideBehavior={busy ? 'ignore' : 'close'}
			onCloseAutoFocus={(event) => {
				event.preventDefault();
				grantButton?.focus();
			}}
		>
			<Dialog.Title class="pr-8">{m.grant_role()}</Dialog.Title>
			<Dialog.Description>{m.grant_role_hint()}</Dialog.Description>
			<GrantRoleForm bind:busy onsaved={refresh} oncancel={() => (open = false)} />
		</Dialog.Content>
	</Dialog.Root>
{:else}
	<PageTitle title={m.page_not_found()} />
	<BlockError text={m.page_not_found_message()} />
	<TextLink href="/people">{m.back_to_people()}</TextLink>
{/if}
